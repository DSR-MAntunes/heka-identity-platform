import { Server } from 'net'

import { MikroORM } from '@mikro-orm/core'
import { PostgreSqlDriver } from '@mikro-orm/postgresql'
import { INestApplication } from '@nestjs/common'
import pg from 'pg'
import request from 'supertest'

import { sleep } from 'src/utils/timers'
import TestMikroOrmConfig from 'test/config/mikro-orm'

import { initializeMikroOrm, startTestApp, waitUntil } from './helpers'

/** A database restart or failover closes the connections of the service, also those in use. */
describe('E2E database connection loss', () => {
  let nestApp: INestApplication
  let app: Server
  // Database time before the app connected: connections that started later are the app's
  let appStartedAt: Date

  async function query<Row>(sql: string, params: unknown[] = []): Promise<Row[]> {
    const { host, port, user, password, dbName } = TestMikroOrmConfig()
    const client = new pg.Client({ host, port, user, password, database: dbName })
    await client.connect()
    try {
      return (await client.query(sql, params)).rows as Row[]
    } finally {
      await client.end()
    }
  }

  async function appConnections(states: string[]): Promise<number> {
    const [{ count }] = await query<{ count: number }>(
      `select count(*)::int as count from pg_stat_activity
        where datname = current_database() and backend_start >= $1 and state = any($2)`,
      [appStartedAt, states],
    )
    return count
  }

  /** Ends every connection of the app, as a database restart does. */
  async function terminateAppConnections(): Promise<number> {
    const rows = await query(
      `select pg_terminate_backend(pid) from pg_stat_activity
        where datname = current_database() and backend_start >= $1 and pid <> pg_backend_pid()`,
      [appStartedAt],
    )
    return rows.length
  }

  /** Runs `fn` and returns the uncaught exceptions it caused; one of those would stop the service. */
  async function uncaughtDuring(fn: () => Promise<void>): Promise<string[]> {
    const uncaught: string[] = []
    const listener = (error: Error) => uncaught.push(error.message)
    process.prependListener('uncaughtException', listener)
    try {
      await fn()
      await sleep(200)
    } finally {
      process.removeListener('uncaughtException', listener)
    }
    return uncaught
  }

  beforeAll(async () => {
    const orm = await initializeMikroOrm()
    await orm.schema.refresh()
    await orm.close(true)

    appStartedAt = (await query<{ now: Date }>('select clock_timestamp() as now'))[0].now
    nestApp = await startTestApp()
    app = nestApp.getHttpServer() as Server
  })

  // Bounded, so that a pool left without connections fails the run instead of hanging it
  afterAll(async () => {
    await nestApp.close()
  }, 20_000)

  test('the service keeps serving requests after the database closes its idle connections', async () => {
    await request(app).get('/health').expect(200)

    const uncaught = await uncaughtDuring(async () => {
      expect(await terminateAppConnections()).toBeGreaterThan(0)
    })

    expect(uncaught).toEqual([])
    await request(app).get('/health').expect(200)
  })

  test('the service keeps serving requests after the database closes connections in use', async () => {
    const orm = nestApp.get<MikroORM<PostgreSqlDriver>>(MikroORM)
    const uncaught = await uncaughtDuring(async () => {
      // Each transaction holds a connection: half of them wait between two queries, half run a query
      const transactions = Array.from({ length: 6 }, (_, i) =>
        orm.em.fork().transactional(async (em) => {
          await em.execute('select 1')
          await em.execute(i % 2 ? 'select pg_sleep(3)' : 'select 1')
          await sleep(i % 2 ? 0 : 3000)
          await em.execute('select 1')
        }),
      )
      await waitUntil(async () => (await appConnections(['active', 'idle in transaction'])) >= 6, { timeout: 2000 })
      // Handled from the start: the running queries reject while the connections are being ended
      const settled = Promise.allSettled(transactions)

      await terminateAppConnections()

      const results = await settled
      expect(results.map((result) => result.status)).toEqual(Array(6).fill('rejected'))
    })

    expect(uncaught).toEqual([])
    // Every connection went back to the pool; one that stays checked out is lost until the service restarts
    const pool = await orm.em.getConnection().getNativeClient()
    await waitUntil(() => pool.totalCount === pool.idleCount, {
      timeout: 2000,
      message: 'A connection was not given back to the pool',
    })
    await request(app).get('/health').expect(200)
  }, 20_000)
})
