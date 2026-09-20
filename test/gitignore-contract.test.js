/**
 * Contrato: scratch local e dumps de anexos ficam fora do git.
 * Lê o .gitignore real — não reimplementa git check-ignore.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const gitignore = readFileSync(join(root, '.gitignore'), 'utf8');

function ignoreLines() {
  return gitignore
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
}

test('.gitignore ignora tmp/ e .codex-remote-attachments/', () => {
  const lines = ignoreLines();
  assert.ok(
    lines.includes('tmp/'),
    'tmp/ (scratch local) deve ser uma linha do .gitignore; .tmp/ de cache não conta'
  );
  assert.ok(
    lines.includes('.codex-remote-attachments/'),
    '.codex-remote-attachments/ deve ser uma linha do .gitignore'
  );
});
