import { EventEmitter } from 'node:events'

import { DbConfig } from '../../src/core/config/configs/db.config'
import { databaseOptions } from '../../src/core/database/database.options'

describe('databaseOptions', () => {
  test('handles the error of an idle pool connection that the database closes', () => {
    const pool = new EventEmitter()
    databaseOptions(new DbConfig({})).driverOptions.onPoolCreated(pool)

    // `emit('error')` without a listener throws, and from a socket event that stops the process
    expect(() => pool.emit('error', new Error('terminating connection due to administrator command'))).not.toThrow()
  })
})
