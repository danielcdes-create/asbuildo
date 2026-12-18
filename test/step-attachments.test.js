import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import {
  createSession,
  recordStepNote,
  addStepAttachment,
  removeStepAttachment,
  normalizeAttachments,
  MAX_STEP_ATTACHMENTS,
  recordTripleMeasure,
  countSessionAttachments,
} from '../js/domain/session.js';
import { stripSessionPhoto, stripStepAttachments } from '../js/domain/sessionLibrary.js';
import { buildSessionFile } from '../js/domain/sessionFile.js';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const tinyJpeg =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGcP//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Bf//Z';

describe('anexos de foto por etapa', () => {
  it('addStepAttachment grava até MAX e rejeita o excesso', () => {
    let s = createSession();
    for (let i = 0; i < MAX_STEP_ATTACHMENTS; i++) {
      const r = addStepAttachment(s, 'setup_photos', {
        dataUrl: tinyJpeg,
        fileName: `a${i}.jpg`,
      });
      assert.equal(r.ok, true);
      s = r.session;
    }
    assert.equal(
      normalizeAttachments(s.measures.setup_photos.attachments).length,
      MAX_STEP_ATTACHMENTS
    );
    const over = addStepAttachment(s, 'setup_photos', { dataUrl: tinyJpeg, fileName: 'x.jpg' });
    assert.equal(over.ok, false);
    assert.match(over.reason, /máximo|max/i);
  });

  it('recordStepNote preserva anexos', () => {
    let s = createSession();
    s = addStepAttachment(s, 'setup_photos', { dataUrl: tinyJpeg, fileName: 'croqui.jpg' }).session;
    s = recordStepNote(s, 'setup_photos', 'Croqui na parede A.');
    assert.equal(s.measures.setup_photos.notes, 'Croqui na parede A.');
    assert.equal(s.measures.setup_photos.attachments.length, 1);
    assert.equal(s.measures.setup_photos.attachments[0].fileName, 'croqui.jpg');
  });

  it('removeStepAttachment e countSessionAttachments', () => {
    let s = createSession();
    const r = addStepAttachment(s, 'setup_photos', { dataUrl: tinyJpeg, fileName: 'a.jpg' });
    s = r.session;
    const id = r.attachment.id;
    assert.equal(countSessionAttachments(s), 1);
    s = removeStepAttachment(s, 'setup_photos', id);
    assert.equal(countSessionAttachments(s), 0);
  });

  it('recordTripleMeasure preserva anexos da medida', () => {
    let s = createSession();
    s = {
      ...s,
      basicDescription: 'x',
      widePhotoDataUrl: tinyJpeg,
    };
    s = addStepAttachment(s, 'wall_1_length', {
      dataUrl: tinyJpeg,
      fileName: 'detalhe.jpg',
    }).session;
    const out = recordTripleMeasure(s, 'wall_1_length', 1000, 1001, 999, 'nota');
    s = out.session;
    assert.equal(s.measures.wall_1_length.attachments.length, 1);
  });

  it('stripSessionPhoto e buildSessionFile sem foto limpam anexos', () => {
    let s = createSession();
    s = {
      ...s,
      widePhotoDataUrl: tinyJpeg,
      widePhotoName: 'wide.jpg',
    };
    s = addStepAttachment(s, 'setup_photos', { dataUrl: tinyJpeg, fileName: 'c.jpg' }).session;
    const stripped = stripSessionPhoto(s);
    assert.equal(stripped.widePhotoDataUrl, null);
    assert.equal(countSessionAttachments(stripped), 0);

    const onlyAtt = stripStepAttachments(s);
    assert.equal(onlyAtt.widePhotoDataUrl, tinyJpeg);
    assert.equal(countSessionAttachments(onlyAtt), 0);

    const file = buildSessionFile(s, { includePhoto: false });
    assert.equal(file.session.widePhotoDataUrl, null);
    assert.equal(countSessionAttachments(file.session), 0);
  });

  it('UI expõe anexar fotos na coleta guiada', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const app = readAppWiringSource(root);
    assert.match(html, /id="step-photo-input"/);
    assert.match(html, /id="btn-add-step-photo"/);
    assert.match(html, /Fotos desta etapa/i);
    assert.match(app, /photoController\.capture/);
    assert.match(app, /renderStepAttachments/);
  });
});
