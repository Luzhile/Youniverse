import Dexie, { Table } from 'dexie';
import { AttentionRef, Galaxy, Planet, Route, SettingRecord, Task, TaskEvent, Wormhole } from './types';

export const CURRENT_SCHEMA_VERSION = 2;

/**
 * Youniverse IndexedDB Database (PRD §15 & §16):
 * v1: galaxies, planets, tasks, taskEvents, settings
 * v2 (P1): wormholes, routes, attentionRefs
 */
export class YouniverseDB extends Dexie {
  galaxies!: Table<Galaxy, string>;
  planets!: Table<Planet, string>;
  tasks!: Table<Task, string>;
  taskEvents!: Table<TaskEvent, string>;
  wormholes!: Table<Wormhole, string>;
  routes!: Table<Route, string>;
  attentionRefs!: Table<AttentionRef, string>;
  settings!: Table<SettingRecord, string>;

  constructor() {
    super('YouniverseDB');
    this.version(1).stores({
      galaxies: 'id, name',
      planets: 'id, galaxyId, name',
      tasks: 'id, planetId, placement, status, kind',
      taskEvents: 'id, taskId, type, timestamp',
      settings: 'key',
    });
    this.version(2).stores({
      galaxies: 'id, name',
      planets: 'id, galaxyId, name',
      tasks: 'id, planetId, placement, status, kind',
      taskEvents: 'id, taskId, type, timestamp',
      wormholes: 'id',
      routes: 'id, name',
      attentionRefs: 'id, taskId, order',
      settings: 'key',
    });
  }
}

export const db = new YouniverseDB();
