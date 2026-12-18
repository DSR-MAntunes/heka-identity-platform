import { Server } from 'net'

import { INestApplication } from '@nestjs/common'
import pg from 'pg'
import request from 'supertest'

import { sleep } from 'src/utils/timers'
import TestMikroOrmConfig from 'test/config/mikro-orm'

import { initializeMikroOrm, startTestApp } from './helpers'

/** A database restart or failover closes the idle connections of the service. */
describe('E2E database connection loss', () => {
  let nestApp: INestApplication
  let app: Server

  beforeAll(async () => {
    const orm = await initializeMikroOrm()
    await orm.schema.refresh()
    // Closed before the test, so that only the connections of the app are idle in the database
    await orm.close(true)

    nestApp = await startTestApp()
    app = nestApp.getHttpServer() as Server
  })

  afterAll(async () => {
    await nestApp.close()
  })

  test('the service keeps serving requests after the database closes its idle connections', async () => {
    await request(app).get('/health').expect(200)

    const { host, port, user, password, dbName } = TestMikroOrmConfig()
    const client = new pg.Client({ host, port, user, password, database: dbName })
    await client.connect()
    try {
      const { rowCount } = await client.query(
        `select pg_terminate_backend(pid) from pg_stat_activity
          where datname = current_database() and pid <> pg_backend_pid() and state = 'idle'`,
      )
      expect(rowCount).toBeGreaterThan(0)
    } finally {
      await client.end()
    }
    // An unhandled `error` event of the connection pool would stop the process here
    await sleep(500)

    await request(app).get('/health').expect(200)
  })
})
