"""Controlled D9 field recorder; never enables app capabilities.
Only the DP10 bool writes observed in Smart Life are permitted.
JSON commands on stdin: observe, laser-on, laser-off, note, stop.
Logs omit identifiers, keys, auth payloads and raw DEVICE_INFO.
"""
import asyncio
import json
import logging
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4
from dump import load_env, StaticCredentials, TuyaBLEDeviceCredentials, TuyaBLEDevice
from bleak import BleakScanner
from tuya_ble.const import TuyaBLECode
logging.disable(logging.CRITICAL)
OUT=Path(__file__).resolve().parents[2]/'artifacts'/'ensaio-d9-xai'
OUT.mkdir(parents=True,exist_ok=True)
LOG=OUT/('d9-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'.jsonl')
started=time.monotonic()
context={'trial':None,'rx':None,'epoch':str(uuid4())}
def emit(kind,**fields):
 row={'at':datetime.now(timezone.utc).isoformat(timespec='milliseconds'),'elapsedMs':round((time.monotonic()-started)*1000),'event':kind,'trial':context['trial'],'epoch':context['epoch'],**fields}
 text=json.dumps(row,ensure_ascii=False)
 with LOG.open('a',encoding='utf8') as file:file.write(text+'\n')
 print(text,flush=True)
class RecordedDevice(TuyaBLEDevice):
 def _build_packets(self,seq_num,code,data,response_to=0):
  emit('tx',seq=seq_num,code=code.name,responseTo=response_to,**({'payloadHex':data.hex()} if code==TuyaBLECode.FUN_SENDER_DPS and data in [bytes.fromhex('0a010101'),bytes.fromhex('0a010100')] else {}))
  return super()._build_packets(seq_num,code,data,response_to)
 def _handle_command_or_response(self,seq_num,response_to,code,data):
  context['rx']={'seq':seq_num,'code':code.name,'responseTo':response_to}
  emit('rx',**context['rx'])
  super()._handle_command_or_response(seq_num,response_to,code,data)
 def _fire_callbacks(self,datapoints):
  for point in datapoints:
   if point.id in [8,9,10] and isinstance(point.value,(bool,int)):
    emit('dp',dp=point.id,value=point.value,type=point.type.name,frame=context['rx'])
  super()._fire_callbacks(datapoints)
async def main():
 env=load_env(Path(__file__).resolve().parent/'.env')
 if not all(env.get(k) for k in ['TUYA_ADDRESS','TUYA_UUID','TUYA_LOCAL_KEY','TUYA_DEVICE_ID']):emit('missing_credentials');return
 emit('scan_started')
 ble=await BleakScanner.find_device_by_address(env['TUYA_ADDRESS'],timeout=20)
 if not ble:emit('not_found');return
 credentials=TuyaBLEDeviceCredentials(uuid=env['TUYA_UUID'],local_key=env['TUYA_LOCAL_KEY'],device_id=env['TUYA_DEVICE_ID'],category=env.get('TUYA_CATEGORY',''),product_id=env.get('TUYA_PRODUCT_ID',''),device_name='D9 Pro',product_model=None,product_name=None)
 device=RecordedDevice(StaticCredentials(credentials),ble)
 try:
  await device.initialize();await asyncio.wait_for(device.update(),30)
  emit('connected',model='D9 Pro',firmware=device.device_version,protocol=device.protocol_version,hardware=device.hardware_version)
  emit('ready',allowed=['observe','laser-on','laser-off','note','stop'])
  while True:
   line=await asyncio.to_thread(sys.stdin.readline)
   if not line:break
   try:
    command=json.loads(line);action=command.get('action');context['trial']=str(command.get('trial','manual'))[:80]
    if action=='stop':break
    if action=='note':
     emit('observer_note',displayMm=command.get('displayMm'),reference=command.get('reference'),physicalButtonTouched=command.get('physicalButtonTouched'),laserObserved=command.get('laserObserved'),note=str(command.get('note',''))[:500]);continue
    if action not in ['observe','laser-on','laser-off']:emit('command_rejected');continue
    seconds=max(1,min(30,float(command.get('seconds',8))))
    emit('trial_started',action=action,seconds=seconds)
    if action!='observe':
     payload=bytes.fromhex('0a010101' if action=='laser-on' else '0a010100')
     # No retry by this driver. The vendor transport may retransmit the same frame.
     await asyncio.wait_for(device._send_packet(TuyaBLECode.FUN_SENDER_DPS,payload),12)
     emit('command_returned',action=action,meaning='ACK is not a distance measurement')
    await asyncio.sleep(seconds);emit('trial_window_closed')
   except Exception as error:emit('trial_error',errorType=type(error).__name__)
 finally:
  await device.stop();emit('disconnected')
if __name__=='__main__':
 try:asyncio.run(main())
 except Exception as error:emit('error',errorType=type(error).__name__)

