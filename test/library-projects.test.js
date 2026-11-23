/**
 * F6 — Projeto multi-ambiente (índice da biblioteca).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  saveSessionToLibrary,
  loadLibrary,
  entryFromSession,
  setLibraryEntryProject,
  renameLibraryProject,
  deleteSessionFromLibrary,
  ensureLibraryProject,
  deleteLibraryProject,
  listProjects,
  groupEntriesByProject,
  reindexOrphanSessionBodies,
  createProjectId,
  NO_PROJECT_LABEL,
  sessionStorageKey,
  LIBRARY_KEY,
} from '../js/domain/sessionLibrary.js';
import { createSession, setBasicDescription, recordTripleMeasure } from '../js/domain/session.js';
import { createStorageAdapter } from '../js/app/adapters/storageAdapter.js';
import { createLibraryController } from '../js/app/controllers/libraryController.js';
import { createAppStore } from '../js/app/store.js';

function mockStorage() {
  /** @type {Record<string, string>} */
  const map = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => {
      map[k] = String(v);
    },
    removeItem: (k) => {
      delete map[k];
    },
    clear: () => {
      for (const k of Object.keys(map)) delete map[k];
    },
    key: (i) => Object.keys(map)[i] ?? null,
    get length() {
      return Object.keys(map).length;
    },
  };
}

describe('F6 library projects', () => {
  it('entryFromSession não inventa projectId/projectName a partir do corpo', () => {
    let s = createSession();
    s = setBasicDescription(s, 'Cozinha');
    // Campos espúrios no corpo (se existirem) não devem vazar para o índice
    s = { ...s, projectId: 'should_not_appear', projectName: 'Hack' };
    const e = entryFromSession(s);
    assert.equal(e.projectId, undefined);
    assert.equal(e.projectName, undefined);
    assert.ok(e.title);
  });

  it('sem projectId → grupo "Sem projeto"', () => {
    const a = {
      id: 'a',
      title: 'A',
      profileId: 'generic',
      updatedAt: '2026-01-01',
      stage: 'intake',
      measureCount: 0,
      hasPhoto: false,
    };
    const b = {
      id: 'b',
      title: 'B',
      profileId: 'generic',
      updatedAt: '2026-01-02',
      stage: 'intake',
      measureCount: 1,
      hasPhoto: false,
      projectId: 'proj_1',
      projectName: 'Casa X',
    };
    const groups = groupEntriesByProject([a, b]);
    assert.equal(groups.length, 2);
    const none = groups.find((g) => g.projectId === null);
    assert.ok(none);
    assert.equal(none.projectName, NO_PROJECT_LABEL);
    assert.equal(none.entries.length, 1);
    assert.equal(none.entries[0].id, 'a');
    const named = groups.find((g) => g.projectId === 'proj_1');
    assert.ok(named);
    assert.equal(named.projectName, 'Casa X');
    assert.equal(named.entries[0].id, 'b');
  });

  it('listProjects ignora Sem projeto e conta ambientes', () => {
    const lib = {
      activeId: null,
      entries: [
        {
          id: '1',
          title: 'A',
          profileId: 'g',
          updatedAt: '1',
          stage: 'intake',
          measureCount: 0,
          hasPhoto: false,
        },
        {
          id: '2',
          title: 'B',
          profileId: 'g',
          updatedAt: '2',
          stage: 'intake',
          measureCount: 0,
          hasPhoto: false,
          projectId: 'p1',
          projectName: 'Obra A',
        },
        {
          id: '3',
          title: 'C',
          profileId: 'g',
          updatedAt: '3',
          stage: 'intake',
          measureCount: 0,
          hasPhoto: false,
          projectId: 'p1',
          projectName: 'Obra A',
        },
        {
          id: '4',
          title: 'D',
          profileId: 'g',
          updatedAt: '4',
          stage: 'intake',
          measureCount: 0,
          hasPhoto: false,
          projectId: 'p2',
          projectName: 'Obra B',
        },
      ],
    };
    const projects = listProjects(lib);
    assert.equal(projects.length, 2);
    const obraA = projects.find((p) => p.id === 'p1');
    assert.equal(obraA.count, 2);
    assert.equal(obraA.name, 'Obra A');
  });

  it('renameLibraryProject atinge todas as entradas do projectId', () => {
    const store = mockStorage();
    const a = setBasicDescription(createSession(), 'Sala');
    const b = setBasicDescription(createSession(), 'Cozinha');
    const c = setBasicDescription(createSession(), 'Outro');
    saveSessionToLibrary(a, store);
    saveSessionToLibrary(b, store);
    saveSessionToLibrary(c, store);
    const pid = createProjectId();
    setLibraryEntryProject(a.id, pid, 'Casa Velha', store);
    setLibraryEntryProject(b.id, pid, 'Casa Velha', store);
    setLibraryEntryProject(c.id, 'other', 'Outro proj', store);

    const next = renameLibraryProject(pid, 'Casa Nova', store);
    const linked = next.entries.filter((e) => e.projectId === pid);
    assert.equal(linked.length, 2);
    for (const e of linked) {
      assert.equal(e.projectName, 'Casa Nova');
    }
    const other = next.entries.find((e) => e.id === c.id);
    assert.equal(other.projectName, 'Outro proj');
  });

  it('writeSessionToLibrary (save) preserva projectId/projectName', () => {
    const store = mockStorage();
    let s = setBasicDescription(createSession(), 'Ambiente com projeto');
    s = recordTripleMeasure(s, 'width_1', 1000, 1000, 1000).session;
    saveSessionToLibrary(s, store);
    const pid = createProjectId();
    setLibraryEntryProject(s.id, pid, 'Residência Z', store);

    // re-save após medir — não pode perder o vínculo
    s = recordTripleMeasure(s, 'width_1', 1010, 1010, 1010).session;
    const saved = saveSessionToLibrary(s, store);
    assert.equal(saved.ok, true);
    const e = loadLibrary(store).entries.find((x) => x.id === s.id);
    assert.equal(e.projectId, pid);
    assert.equal(e.projectName, 'Residência Z');
    // título custom também permanece se renomeado
  });

  it('reindexOrphanSessionBodies preserva projectId/projectName', () => {
    const store = mockStorage();
    const s = setBasicDescription(createSession(), 'Órfão protegido');
    saveSessionToLibrary(s, store);
    const pid = 'proj_keep_me';
    setLibraryEntryProject(s.id, pid, 'Projeto Persistente', store);

    // Simula reindex: corpo intacto, entrada no índice com projeto
    const before = loadLibrary(store).entries.find((e) => e.id === s.id);
    assert.equal(before.projectId, pid);

    const r = reindexOrphanSessionBodies(store);
    assert.equal(r.ok, true);
    const after = r.library.entries.find((e) => e.id === s.id);
    assert.ok(after);
    assert.equal(after.projectId, pid);
    assert.equal(after.projectName, 'Projeto Persistente');
  });

  it('reindex com repair de id no corpo ainda preserva projeto no índice', () => {
    const store = mockStorage();
    const slotId = 'sess_proj_slot';
    const body = { ...createSession(), id: 'sess_wrong_id' };
    store.setItem(
      sessionStorageKey(slotId),
      JSON.stringify({
        format: 'asbuildo-session-v1',
        app: 'asbuildo',
        session: body,
      })
    );
    store.setItem(
      LIBRARY_KEY,
      JSON.stringify({
        activeId: slotId,
        entries: [
          {
            id: slotId,
            title: 'Com projeto',
            profileId: 'generic',
            updatedAt: new Date().toISOString(),
            stage: 'intake',
            measureCount: 0,
            hasPhoto: false,
            projectId: 'proj_repair',
            projectName: 'Obra Repair',
          },
        ],
      })
    );
    const r = reindexOrphanSessionBodies(store);
    assert.equal(r.ok, true);
    const e = r.library.entries.find((x) => x.id === slotId);
    assert.ok(e);
    assert.equal(e.projectId, 'proj_repair');
    assert.equal(e.projectName, 'Obra Repair');
  });

  it('storageAdapter + libraryController expõem APIs de projeto', () => {
    const local = mockStorage();
    const storage = createStorageAdapter({ local });
    const appStore = createAppStore({ session: createSession() });
    const s = setBasicDescription(createSession(), 'Ctrl');
    const saved = storage.saveSessionToLibrary(s);
    assert.equal(saved.ok, true);
    appStore.setState({ library: saved.library, session: saved.session });

    const ctrl = createLibraryController(appStore, {
      storage,
      files: {
        downloadSessionFile: async () => ({ ok: true }),
        readTextFile: async () => ({ ok: false }),
        parseSessionFile: () => ({ ok: false }),
      },
      ensureSession: (x) => x,
      restoreStepIndex: () => {},
      confirm: async () => true,
    });

    const pid = storage.createProjectId();
    assert.ok(pid.startsWith('proj_'));
    const moved = ctrl.setEntryProject(s.id, pid, 'Via controller');
    assert.equal(moved.ok, true);
    assert.equal(moved.library.entries.find((e) => e.id === s.id).projectName, 'Via controller');

    const renamed = ctrl.renameProject(pid, 'Nome final');
    assert.equal(renamed.library.entries.find((e) => e.id === s.id).projectName, 'Nome final');

    const listed = ctrl.listProjects();
    assert.equal(listed.length, 1);
    assert.equal(listed[0].name, 'Nome final');

    const groups = storage.groupEntriesByProject(appStore.getState().library.entries);
    assert.ok(groups.some((g) => g.projectId === pid));
  });

  it('setLibraryEntryProject(null) remove vínculo (volta a Sem projeto)', () => {
    const store = mockStorage();
    const s = setBasicDescription(createSession(), 'X');
    saveSessionToLibrary(s, store);
    setLibraryEntryProject(s.id, 'p1', 'Temp', store);
    setLibraryEntryProject(s.id, null, null, store);
    const e = loadLibrary(store).entries.find((x) => x.id === s.id);
    assert.equal(e.projectId, undefined);
    assert.equal(e.projectName, undefined);
    const groups = groupEntriesByProject(loadLibrary(store).entries);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].projectId, null);
    assert.equal(groups[0].projectName, NO_PROJECT_LABEL);
  });

  it('excluir um cômodo não apaga a obra nem os outros cômodos', () => {
    const store = mockStorage();
    const kitchen = setBasicDescription(createSession(), 'Cozinha');
    const living = setBasicDescription(createSession(), 'Sala');
    saveSessionToLibrary(kitchen, store);
    saveSessionToLibrary(living, store);
    const pid = createProjectId();
    setLibraryEntryProject(kitchen.id, pid, 'Casa Silva', store);
    setLibraryEntryProject(living.id, pid, 'Casa Silva', store);

    const afterOne = deleteSessionFromLibrary(kitchen.id, store);
    assert.equal(afterOne.library.entries.length, 1);
    assert.equal(afterOne.library.entries[0].id, living.id);
    assert.equal(afterOne.library.entries[0].projectId, pid);
    assert.ok(afterOne.library.projects.some((p) => p.id === pid && p.name === 'Casa Silva'));
    const stillThere = groupEntriesByProject(afterOne.library.entries, {
      projects: afterOne.library.projects,
    }).find((g) => g.projectId === pid);
    assert.equal(stillThere.entries.length, 1);
    assert.equal(stillThere.entries[0].id, living.id);

    const afterLast = deleteSessionFromLibrary(living.id, store);
    assert.equal(afterLast.library.entries.length, 0);
    assert.ok(afterLast.library.projects.some((p) => p.id === pid));
    const empty = groupEntriesByProject(afterLast.library.entries, {
      projects: afterLast.library.projects,
    }).find((g) => g.projectId === pid);
    assert.ok(empty);
    assert.equal(empty.entries.length, 0);
    assert.equal(empty.projectName, 'Casa Silva');

    const removed = deleteLibraryProject(pid, store);
    assert.equal(
      removed.projects.some((p) => p.id === pid),
      false
    );
  });

  it('ensureLibraryProject cria a obra antes do primeiro cômodo', () => {
    const store = mockStorage();
    const lib = ensureLibraryProject('proj_vazia', 'Obra vazia', store);
    assert.equal(lib.entries.length, 0);
    const group = groupEntriesByProject(lib.entries, { projects: lib.projects }).find(
      (g) => g.projectId === 'proj_vazia'
    );
    assert.equal(group.projectName, 'Obra vazia');
    assert.equal(group.entries.length, 0);
  });
});
