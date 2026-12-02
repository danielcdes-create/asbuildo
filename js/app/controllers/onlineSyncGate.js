// @ts-check
/**
 * Coalesce overlapping syncOnlineNow calls. A caller that arrives while a run
 * is in flight waits for the *follow-up* run (which ORs includePhoto), not for
 * the in-flight result. The original caller still receives its own run.
 *
 * @param {(opts: { includePhoto: boolean }) => Promise<any>} run
 */
export function createOnlineSyncGate(run) {
  /** @type {Promise<any>|null} */
  let inflight = null;
  let dirty = false;
  let includePhotoQueued = false;
  /** @type {Array<{ resolve: (v: any) => void, reject: (e: any) => void }>} */
  let waiters = [];

  async function syncOnlineNow(opts = {}) {
    if (opts.includePhoto === true) includePhotoQueued = true;
    if (inflight) {
      dirty = true;
      return new Promise((resolve, reject) => {
        waiters.push({ resolve, reject });
      });
    }
    const includePhoto = opts.includePhoto === true || includePhotoQueued;
    includePhotoQueued = false;
    inflight = Promise.resolve().then(() => run({ includePhoto }));
    let result;
    try {
      result = await inflight;
    } finally {
      inflight = null;
      if (dirty || waiters.length > 0) {
        dirty = false;
        const queued = waiters;
        waiters = [];
        const photo = includePhotoQueued;
        includePhotoQueued = false;
        const relaunch = syncOnlineNow({ includePhoto: photo });
        relaunch.then(
          (next) => {
            for (const w of queued) w.resolve(next);
          },
          (err) => {
            for (const w of queued) w.reject(err);
          }
        );
      }
    }
    return result;
  }

  return { syncOnlineNow };
}
