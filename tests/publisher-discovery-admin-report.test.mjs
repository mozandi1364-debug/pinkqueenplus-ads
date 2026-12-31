import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { getPublisherDiscoveryAdminReport } from '../lib/publisher-discovery-admin-report.mjs';
const migration = await readFile(new URL('../migrations/20261231_publisher_discovery_observations.sql', import.meta.url), 'utf8');
function adapter(sqlite) {
  return { prepare(sql) { return {
    first: async () => sqlite.prepare(sql).get(),
    all: async () => ({results:sqlite.prepare(sql).all()}),
    bind(...args) { return {
      first: async () => sqlite.prepare(sql).get(...args),
      all: async () => ({results:sqlite.prepare(sql).all(...args)})
    }; }
  }; } };
}
test('denies anonymous and non-admin principals before database access', async () => {
  const db={prepare(){throw Error('must not query');}};
  await assert.rejects(getPublisherDiscoveryAdminReport({db,principal:null}),{status:403});
  await assert.rejects(getPublisherDiscoveryAdminReport({db,principal:{authenticated:true,role:'user'}}),{status:403});
  await assert.rejects(getPublisherDiscoveryAdminReport({db,principal:{authenticated:false,role:'admin'}}),{status:403});
});
test('admin counters and evidence are derived from persisted SQLite rows', async () => {
 const sqlite=new DatabaseSync(':memory:');
 try {
  sqlite.exec(migration);
  sqlite.prepare(`INSERT INTO pp_publisher_discovery_observations
   (observation_id,idempotency_key,host_key,source_url,observed_at,http_status,page_title,site_name,ad_links_json,evidence_excerpt,signal_status,failure_reason,run_id)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('o1','k1','example.com','https://example.com/advertise','2026-12-31T00:00:00.000Z',200,'Advertise','Example','["https://example.com/media-kit"]','Press contact press@example.com call +1 415 555 0123','needs_review',null,'r1');
  sqlite.prepare(`INSERT INTO pp_publisher_discovery_observations
   (observation_id,idempotency_key,host_key,source_url,observed_at,http_status,ad_links_json,signal_status,failure_reason,run_id)
   VALUES (?,?,?,?,?,?,?,?,?,?)`).run('o2','k2','blocked.example','https://blocked.example/','2026-12-31T00:01:00.000Z',null,'[]','blocked','robots_denied','r1');
  sqlite.prepare(`INSERT INTO pp_publisher_discovery_observations
   (observation_id,idempotency_key,host_key,source_url,observed_at,http_status,ad_links_json,signal_status,run_id)
   VALUES (?,?,?,?,?,?,?,?,?)`).run('o3','k3','example.com','https://example.com/advertise','2026-12-31T00:02:00.000Z',200,'["https://example.com/media-kit"]','verified_source','r2');
  sqlite.prepare('INSERT INTO pp_publisher_discovery_host_state (host_key,attempt_count,failure_count) VALUES (?,?,?)').run('example.com',2,0);
  const report=await getPublisherDiscoveryAdminReport({db:adapter(sqlite),principal:{authenticated:true,role:'admin'}});
  assert.equal(report.counts.trackedHostAttempts,2); assert.equal(report.counts.fetched,2);
   assert.equal(report.counts.humanVerifiedSourceLinks,1); assert.equal(report.counts.observedAdLinks,2);
   assert.equal(report.counts.repeatedHostUrlObservations,1); assert.equal(report.counts.robotsBlocks,1);
  assert.equal(report.counts.reviewQueue,1); assert.equal(report.counts.persistedObservations,3);
  assert.equal(report.observations.length,3);
   const contactObservation=report.observations.find(row=>row.observationId==='o1');
   assert.equal(contactObservation.evidenceExcerpt, 'Press contact [redacted email] call [redacted phone]');
   assert.equal(contactObservation.evidenceExcerpt.includes('press@example.com'), false);
   assert.equal(contactObservation.evidenceExcerpt.includes('415 555 0123'), false);
 } finally { sqlite.close(); }
});
test('rejects unbounded report limits',async()=>{
 await assert.rejects(getPublisherDiscoveryAdminReport({db:{prepare(){}},principal:{authenticated:true,role:'admin'},limit:10001}),/limit must be between/);
});
