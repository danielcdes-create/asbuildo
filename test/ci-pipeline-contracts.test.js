/**
 * Contratos automatizados de infraestrutura, particionamento de testes,
 * preservação integral de gates de CI/CD, cache Docker imune a bump de versão
 * e idempotência incremental do staging Tauri.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectDomainCoverageTestFiles, collectTestFiles } from '../scripts/coverage-gate.mjs';
import { listAllTestFiles, selectTests, shardFilesLpt } from '../scripts/run-tests.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('Infraestrutura CI/CD, Docker e Particionamento LPT (Zero Perda de Gates)', () => {
  it('particiona 100% dos arquivos .test.js entre unit e e2e (4 shards + rust-server-e2e) sem omissão ou duplicata', () => {
    const allFiles = listAllTestFiles(join(ROOT, 'test')).map((f) =>
      relative(ROOT, f).split('\\').join('/')
    );
    const unitFiles = selectTests({ projectRoot: ROOT, mode: 'unit' });
    const e2eAll = selectTests({ projectRoot: ROOT, mode: 'e2e' });
    const e2eShardedPool = selectTests({
      projectRoot: ROOT,
      mode: 'e2e',
      excludeRustE2e: true,
    });

    assert.equal(
      unitFiles.length + e2eAll.length,
      allFiles.length,
      'unit + e2e deve cobrir exatamente 100% de test/**/*.test.js'
    );
    const combined = new Set([...unitFiles, ...e2eAll]);
    assert.equal(combined.size, allFiles.length, 'nenhum arquivo pode ser perdido ou duplicado');

    assert.ok(e2eAll.includes('test/rust-server-e2e.test.js'));
    assert.equal(e2eShardedPool.includes('test/rust-server-e2e.test.js'), false);

    const shardUnion = [];
    for (let s = 1; s <= 4; s += 1) {
      const shard = shardFilesLpt(e2eShardedPool, s, 4);
      assert.ok(shard.length > 0, `shard ${s}/4 não pode estar vazio`);
      shardUnion.push(...shard);
    }
    assert.equal(shardUnion.length, e2eShardedPool.length);
    assert.equal(new Set(shardUnion).size, e2eShardedPool.length);

    // Cobertura c8 + coverage-gate.test.js cobre 100% dos testes unitários
    const covDomainFiles = collectDomainCoverageTestFiles(join(ROOT, 'test')).map((f) =>
      relative(ROOT, f).split('\\').join('/')
    );
    const unitSet = new Set(unitFiles);
    const covPlusSelf = new Set([...covDomainFiles, 'test/coverage-gate.test.js']);
    assert.deepEqual([...covPlusSelf].sort(), [...unitSet].sort());
    assert.equal(collectTestFiles(join(ROOT, 'test')).length, allFiles.length);
  });

  it('ci.yml preserva todos os gates obrigatórios, deduplicação branch/tag e bloqueio concentrado em release-gate', () => {
    const ci = readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');

    // Concorrência e deduplicação de commit/tag
    assert.match(ci, /concurrency:/);
    assert.match(ci, /dedup:/);
    assert.match(ci, /workflow_dispatch:/);

    // Todos os gates de qualidade, segurança, cobertura, Rust, Tauri, Docker e pacote VPS presentes
    for (const requiredGate of [
      'npm audit --audit-level=moderate',
      'npm run check:fast',
      'npm run coverage',
      'test/coverage-gate.test.js',
      'npm run audit',
      'npm run review',
      'npm run probe',
      'cargo fmt --all -- --check',
      'cargo clippy --workspace --all-targets -- -D warnings',
      'cargo test --workspace',
      'cargo build --release -p asbuildo-server --target x86_64-unknown-linux-musl',
      '--build-pwa --check',
      'scripts/build-vps-package.py',
      'type=gha,mode=max',
      'test/rust-server-e2e.test.js',
      'cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings',
      'cargo test --manifest-path src-tauri/Cargo.toml --lib',
      'release-gate:',
    ]) {
      assert.ok(ci.includes(requiredGate), `ci.yml deve preservar o gate: ${requiredGate}`);
    }

    // Cache imune a bump de versão (remove lock.version antes do hash)
    assert.match(ci, /delete lock\.version/);
    assert.match(ci, /\.cache\/ms-playwright/);
  });

  it('Dockerfile separa camada de dependências Rust normalizada (0.0.0) e preserva usuário não-root e healthcheck', () => {
    const dockerfile = readFileSync(join(ROOT, 'Dockerfile'), 'utf8');
    assert.match(dockerfile, /FROM rust:[^\s]+ AS rust-deps/);
    assert.match(dockerfile, /version = "0\.0\.0"/);
    assert.match(dockerfile, /--mount=type=cache,target=\/usr\/local\/cargo\/registry/);
    assert.match(dockerfile, /FROM runtime-base AS runtime\b/);
    assert.match(dockerfile, /USER asbuildo/);
    assert.match(dockerfile, /HEALTHCHECK[\s\S]*--health-check/);
    // Sem camada duplicada de `RUN chmod +x /app/asbuildo-server`
    assert.doesNotMatch(dockerfile, /RUN chmod \+x \/app\/asbuildo-server/);
    assert.match(dockerfile, /COPY --chmod=0755/);
  });

  it('stage-tauri-dist.mjs é idempotente e preserva mtime em execuções consecutivas sem mudanças', () => {
    execFileSync(process.execPath, ['scripts/stage-tauri-dist.mjs'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    const indexDist = join(ROOT, 'dist-tauri', 'index.html');
    const beforeMtime = statSync(indexDist).mtimeMs;

    const secondOut = execFileSync(process.execPath, ['scripts/stage-tauri-dist.mjs'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    const afterMtime = statSync(indexDist).mtimeMs;
    assert.match(secondOut, /0 atualizados, 0 removidos/);
    assert.equal(afterMtime, beforeMtime, 'mtime de dist-tauri/index.html deve ser preservado');
  });
});
