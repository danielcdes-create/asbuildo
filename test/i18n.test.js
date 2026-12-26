/**
 * I18N-01: paridade pt-BR/en-US, fallback observável, cobertura de catálogos.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GUIDE_STEPS } from '../js/domain/guide.js';
import { PROFILES, MODULE_DEFS, QTY_UI } from '../js/domain/profiles.js';
import { MEASURE_ROLES, getMeasureRole } from '../js/domain/dimensions.js';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
import {
  UI_STRINGS,
  assertI18nKeyParity,
  t,
  resetMissingI18nKeys,
  getMissingI18nKeys,
  I18N_MISSING_PREFIX,
  applyChromeI18n,
  localizeGuideStep,
  getGlossaryEntries,
  formatGuideProgress,
  tModuleLabel,
  tModuleHint,
  tModuleFixedLabel,
  tProfileDesc,
  tQtyLabel,
  tMeasureLabel,
  tAxisWord,
  measurementPhotoText,
} from '../js/domain/i18n.js';
import { exportHumanReport } from '../js/domain/export.js';
import { createSession } from '../js/domain/session.js';
import { guideCatalogEnglish } from '../js/domain/guideEnglishCatalog.js';
import { SINK_COMPONENT_TYPES } from '../js/domain/sinkAssembly.js';

describe('I18N-01 key parity gate', () => {
  it('todas as chaves têm pt-BR e en-US', () => {
    assert.doesNotThrow(() => assertI18nKeyParity());
    const keys = Object.keys(UI_STRINGS);
    assert.ok(keys.length > 200, `catálogo pequeno demais: ${keys.length}`);
  });

  it('cobre os textos técnicos do guia em inglês e preserva as referências de medida', () => {
    for (const step of GUIDE_STEPS) {
      const en = localizeGuideStep(step, 'en-US');
      assert.equal(localizeGuideStep(step, 'pt-BR'), step);
      for (const field of ['title', 'why', 'how', 'toolTip', 'section']) {
        if (!step[field]) continue;
        assert.ok(guideCatalogEnglish(step[field]), step.id + '.' + field);
        for (const token of step[field].match(
          /\b(?:Int|Ext|NPA|Lint|Lext|Cint|Aint|Dint|D9 Pro)\b/g
        ) || [])
          assert.ok(en[field].includes(token), step.id + '.' + field + ' ' + token);
      }
    }
    const floor = GUIDE_STEPS.find((step) => step.id === 'ceiling_slope_howto');
    assert.ok(floor);
    assert.match(localizeGuideStep(floor, 'en-US').how, /arctan/);
  });

  it('traduz instruções de peças da pia mantendo o código da peça e o identificador do campo', () => {
    for (const component of SINK_COMPONENT_TYPES) {
      assert.ok(guideCatalogEnglish(component.description), component.kind);
      for (const field of component.fields) {
        const step = {
          id: 'fixture_' + field.key,
          title: 'PT-01 · ' + field.label,
          sinkComponentKind: component.kind,
          sinkFieldKey: field.key,
        };
        const en = localizeGuideStep(step, 'en-US');
        assert.equal(en.id, step.id);
        assert.equal(en.title, 'PT-01 · ' + guideCatalogEnglish(field.label));
        assert.ok(en.how.startsWith(guideCatalogEnglish(field.how)));
      }
    }
  });

  it('catálogo cobre domínios exigidos', () => {
    const prefixes = [
      'badge.',
      'heading.',
      'library.',
      'privacy.',
      'recovery.',
      'glossary.',
      'guide.',
      'report.',
      'profiles.profile.',
      'profiles.module.',
      'profiles.qty.',
    ];
    for (const p of prefixes) {
      const n = Object.keys(UI_STRINGS).filter((k) => k.startsWith(p)).length;
      assert.ok(n > 0, `sem chaves com prefixo ${p}`);
    }
  });

  it('guide.step cobre todas as etapas do catálogo', () => {
    for (const step of GUIDE_STEPS) {
      assert.ok(UI_STRINGS[`guide.step.${step.id}.title`], step.id);
    }
  });

  it('todo data-i18n usado em index.html existe no catálogo (acha typo/chave órfã)', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const keys = [...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(keys.length > 60, `poucas ocorrências de data-i18n: ${keys.length}`);
    const missing = keys.filter((k) => !UI_STRINGS[k]);
    assert.deepEqual(missing, [], `data-i18n aponta pra chave inexistente: ${missing.join(', ')}`);
  });

  it('profiles cobre perfis, módulos e qty UI', () => {
    for (const id of Object.keys(PROFILES)) {
      assert.ok(UI_STRINGS[`profiles.profile.${id}.label`], id);
    }
    for (const id of Object.keys(MODULE_DEFS)) {
      assert.ok(UI_STRINGS[`profiles.module.${id}.label`], id);
    }
    for (const id of Object.keys(QTY_UI)) {
      assert.ok(UI_STRINGS[`profiles.qty.${id}.label`], id);
    }
  });
});

describe('I18N-01 catálogo de perfil/módulo/quantidade resolve de verdade (achado médio #8)', () => {
  const PT_ACCENT_RE = /[a-zà-ÿ]*[çãõáéíóúâêôàü][a-zà-ÿ]*/i;

  it('tModuleLabel: en-US difere de pt-BR e não sobra acento pt-BR', () => {
    for (const id of Object.keys(MODULE_DEFS)) {
      const pt = tModuleLabel(id, 'pt-BR');
      const en = tModuleLabel(id, 'en-US');
      assert.equal(pt, MODULE_DEFS[id].label);
      assert.notEqual(en, pt, `${id}: en-US igual a pt-BR`);
      assert.doesNotMatch(en, PT_ACCENT_RE, `${id}: "${en}" ainda tem pt-BR`);
    }
  });

  it('tModuleHint: lê do catálogo (não do fallback) quando a chave existe', () => {
    // Passa um fallback deliberadamente errado — se a função devolvesse o
    // fallback em vez de consultar o catálogo, o teste pegaria isso (era
    // exatamente o estado de "código morto" antes do fix: o catálogo
    // existia mas nunca era chamado pela tela de intake).
    for (const [id, def] of Object.entries(MODULE_DEFS)) {
      if (!def.hint) continue;
      const key = `profiles.module.${id}.hint`;
      assert.ok(UI_STRINGS[key], `catálogo sem ${key}`);
      assert.equal(tModuleHint(id, 'FALLBACK_ERRADO', 'pt-BR'), UI_STRINGS[key]['pt-BR']);
      assert.equal(tModuleHint(id, 'FALLBACK_ERRADO', 'en-US'), UI_STRINGS[key]['en-US']);
    }
  });

  it('tModuleFixedLabel: lê do catálogo (não do fallback) quando a chave existe', () => {
    for (const [id, def] of Object.entries(MODULE_DEFS)) {
      if (!def.fixedGuideLabel) continue;
      const key = `profiles.module.${id}.fixedGuideLabel`;
      assert.ok(UI_STRINGS[key], `catálogo sem ${key}`);
      assert.equal(tModuleFixedLabel(id, 'FALLBACK_ERRADO', 'pt-BR'), UI_STRINGS[key]['pt-BR']);
      assert.equal(tModuleFixedLabel(id, 'FALLBACK_ERRADO', 'en-US'), UI_STRINGS[key]['en-US']);
    }
  });

  it('tProfileDesc: lê do catálogo (bug profile.desc vs description corrigido — antes a chave nunca era criada)', () => {
    for (const [id, profile] of Object.entries(PROFILES)) {
      const key = `profiles.profile.${id}.desc`;
      assert.ok(UI_STRINGS[key], `catálogo sem ${key} (bug profile.desc/description)`);
      assert.equal(UI_STRINGS[key]['pt-BR'], profile.description);
      assert.equal(tProfileDesc(id, 'FALLBACK_ERRADO', 'pt-BR'), profile.description);
      assert.equal(tProfileDesc(id, 'FALLBACK_ERRADO', 'en-US'), UI_STRINGS[key]['en-US']);
    }
  });

  it('tQtyLabel: lê do catálogo por locale (não sempre pt-BR hardcoded)', () => {
    for (const id of Object.keys(QTY_UI)) {
      const key = `profiles.qty.${id}.label`;
      assert.equal(tQtyLabel(id, 'pt-BR'), UI_STRINGS[key]['pt-BR']);
      assert.equal(tQtyLabel(id, 'en-US'), UI_STRINGS[key]['en-US']);
    }
  });

  it('MEASURE_ROLES: todo id vira uma chave measure.role.<id>.label no catálogo', () => {
    for (const id of Object.keys(MEASURE_ROLES)) {
      assert.ok(UI_STRINGS[`measure.role.${id}.label`], id);
    }
  });

  it('tMeasureLabel: lê do catálogo (não do fallback) para ids reais do domain', () => {
    for (const id of Object.keys(MEASURE_ROLES)) {
      const key = `measure.role.${id}.label`;
      assert.equal(tMeasureLabel(id, 'FALLBACK_ERRADO', 'pt-BR'), UI_STRINGS[key]['pt-BR']);
      assert.equal(tMeasureLabel(id, 'FALLBACK_ERRADO', 'en-US'), UI_STRINGS[key]['en-US']);
    }
  });

  it('tMeasureLabel: id desconhecido cai no fallback (não quebra) e getMeasureRole/tAxisWord ficam consistentes', () => {
    const role = getMeasureRole('id_totalmente_desconhecido');
    assert.equal(role.label, 'Dimensão');
    assert.equal(tMeasureLabel('id_totalmente_desconhecido', role.label, 'pt-BR'), 'Dimensão');
    assert.equal(tAxisWord('pt-BR'), 'eixo');
    assert.equal(tAxisWord('en-US'), 'axis');
  });
});

describe('I18N-01 fallback observável', () => {
  it('t() marca chave ausente e retorna marcador', () => {
    resetMissingI18nKeys();
    const out = t('missing.key.xyz', 'en-US');
    assert.ok(out.startsWith(I18N_MISSING_PREFIX));
    assert.ok(out.includes('missing.key.xyz'));
    assert.deepEqual(getMissingI18nKeys(), ['missing.key.xyz']);
  });

  it('applyChromeI18n aplica fallback e data-i18n-missing', () => {
    resetMissingI18nKeys();
    const el = {
      tagName: 'SPAN',
      textContent: '',
      attrs: {},
      getAttribute(k) {
        return this.attrs[k] ?? null;
      },
      setAttribute(k, v) {
        this.attrs[k] = String(v);
      },
      removeAttribute(k) {
        delete this.attrs[k];
      },
      hasAttribute(k) {
        return k in this.attrs;
      },
    };
    const root = {
      querySelectorAll(sel) {
        return sel === '[data-i18n]' ? [el] : [];
      },
    };
    el.getAttribute = (k) => (k === 'data-i18n' ? 'totally.missing.key' : (el.attrs[k] ?? null));
    applyChromeI18n(/** @type {any} */ (root), 'en-US');
    assert.match(el.textContent, /\[i18n:totally\.missing\.key\]/);
    assert.equal(el.attrs['data-i18n-missing'], 'totally.missing.key');
  });

  it('applyChromeI18n sincroniza documentElement.lang (I18N-RT)', () => {
    const docEl = { lang: 'pt-BR' };
    const root = {
      ownerDocument: { documentElement: docEl },
      querySelectorAll() {
        return [];
      },
    };
    applyChromeI18n(/** @type {any} */ (root), 'en-US');
    assert.equal(docEl.lang, 'en-US');
    applyChromeI18n(/** @type {any} */ (root), 'pt-BR');
    assert.equal(docEl.lang, 'pt-BR');
  });

  it('guide runtime keys en-US (I18N-RT)', () => {
    assert.equal(t('guide.stepCounter', 'en-US', { current: '2', total: '10' }), 'Step 2 of 10');
    assert.equal(t('guide.sectionAria', 'en-US', { section: 'Walls' }), 'Section: Walls');
    assert.match(t('guide.suggestLTitle', 'en-US'), /Suggest L/);
  });

  it('library/guide/help/aria/ai residual keys en-US', () => {
    assert.match(t('library.confirm.newEnv', 'en-US'), /NEW environment/i);
    assert.match(t('guide.msg.markedAbsent', 'en-US'), /absent \(N\/A\)/i);
    assert.match(t('help.description', 'en-US'), /^Help:/);
    assert.match(t('aria.lightboxClose', 'en-US'), /Close/i);
    assert.match(t('ai.pipeline.noPhotos', 'en-US'), /wide photos/i);
    assert.match(t('privacy.clearConfirm', 'en-US'), /CLEAR ALL/i);
    assert.match(t('ai.apply.confirm', 'en-US'), /APPLY AI SUGGESTION/i);
    assert.match(t('photo.persist.ok', 'en-US'), /Photo saved/i);
    assert.match(t('ai.consent.dialog', 'en-US'), /AI CONSENT/i);
  });
});

describe('I18N-01 lexicon e localização', () => {
  it('glossário en-US preserva NPA/Int/Ext', () => {
    const entries = getGlossaryEntries('en-US');
    assert.equal(entries[0].term, 'NPA');
    assert.match(entries[1].def, /Lint/);
    assert.match(entries[2].def, /Lext/);
  });

  it('localizeGuideStep traduz título mantendo Lint/Lext', () => {
    const step = GUIDE_STEPS.find((s) => s.id === 'door_1_width');
    assert.ok(step);
    const en = localizeGuideStep(step, 'en-US');
    assert.match(en.title, /Lint/);
    assert.match(en.title, /Door 1/i);
    for (const tok of ['NPA', 'Int', 'Ext', 'Lint', 'Lext']) {
      const sample = Object.values(UI_STRINGS).find(
        (row) => row['en-US']?.includes(tok) || row['pt-BR']?.includes(tok)
      );
      if (sample) {
        assert.ok(sample['en-US'].includes(tok), `en-US perdeu token ${tok}`);
      }
    }
  });

  it('formatGuideProgress localiza rótulo', () => {
    const en = formatGuideProgress({ done: 2, total: 5, profileId: 'essential' }, 'en-US');
    assert.match(en, /Completed/i);
    assert.match(en, /essential/i);
    assert.doesNotMatch(en, /Resolved \(measures or N\/A\)/i);
  });

  it('exportHumanReport en-US usa cabeçalho localizado', () => {
    const session = createSession();
    session.settings = { ...session.settings, locale: 'en-US' };
    session.basicDescription = 'Test room';
    const text = exportHumanReport(session, GUIDE_STEPS.slice(0, 5));
    assert.match(text, /As-built report/i);
    assert.match(text, /Convention:/i);
    assert.match(text, /Int \(Lint/);
    assert.doesNotMatch(text, /Relatório de as-built/);
  });

  it('measurementPhotoText traduz o editor de cotas e prefixos parciais em en-US', () => {
    assert.equal(measurementPhotoText('Concluir edição', 'pt-BR'), 'Concluir edição');
    assert.equal(measurementPhotoText('Concluir edição', 'en-US'), 'Finish editing');
    assert.equal(
      measurementPhotoText('Conflito: usar variante 2', 'en-US'),
      'Conflict: use variant 2'
    );
    assert.equal(measurementPhotoText(null, 'en-US'), null);
  });
});
