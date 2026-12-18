import { Server } from 'net'
import { gunzipSync } from 'zlib'

import { MikroORM } from '@mikro-orm/core'
import { PostgreSqlDriver, SchemaGenerator } from '@mikro-orm/postgresql'
import { INestApplication } from '@nestjs/common'
import request from 'supertest'

import { Role } from 'src/common/auth'
import { uuid } from 'src/utils/misc'

import { initializeMikroOrm, startTestApp } from './helpers'
import { createAuthToken } from './helpers/jwt'

/** The indexes whose bit is set in a W3C status list. */
function setIndexes(encodedList: string, size: number): number[] {
  // Multibase base64url (a `u` prefix) of the gzipped bitstring; index 0 is the leftmost bit of the first byte
  const bits = gunzipSync(Buffer.from(encodedList.slice(1), 'base64url'))
  return Array.from({ length: size }, (_, index) => index).filter((index) => bits[index >> 3] & (0x80 >> (index & 7)))
}

describe('E2E W3C status list', () => {
  let ormSchemaGenerator: SchemaGenerator
  let orm: MikroORM<PostgreSqlDriver>

  let nestApp: INestApplication
  let app: Server

  beforeAll(async () => {
    orm = await initializeMikroOrm()
    ormSchemaGenerator = orm.schema
    await ormSchemaGenerator.refresh()

    nestApp = await startTestApp()
    app = nestApp.getHttpServer() as Server
  })

  afterAll(async () => {
    await nestApp.close()
    await ormSchemaGenerator.clear()
    await orm.close(true)
  })

  test('parallel updates of different indexes are all stored', async () => {
    const token = await createAuthToken(uuid(), Role.Issuer, uuid())
    const size = 100
    const created = await request(app)
      .post('/status-lists')
      .auth(token, { type: 'bearer' })
      .send({ issuer: 'did:example:issuer', size })
      .expect(201)
    const id = created.body.id as string

    const indexes = Array.from({ length: 10 }, (_, i) => i * 7)
    await Promise.all(
      indexes.map((index) =>
        request(app)
          .put(`/status-lists/${id}`)
          .auth(token, { type: 'bearer' })
          .send({ indexes: [index], revoked: true })
          .expect(200),
      ),
    )

    const statusList = await request(app).get(`/status-lists/${id}`).auth(token, { type: 'bearer' }).expect(200)
    expect(setIndexes(statusList.body.encodedList as string, size)).toEqual(indexes)
  }, 30_000)
})
