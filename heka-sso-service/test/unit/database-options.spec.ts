import { EventEmitter } from 'node:events'

import { Logger } from '@nestjs/common'

import { DbConfig } from '../../src/core/config/configs/db.config'
import { databaseOptions } from '../../src/core/database/database.options'

describe('databaseOptions', () => {
  test('logs the error of an idle pool connection that the database closes', () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
    const pool = new EventEmitter()
    databaseOptions(new DbConfig({})).driverOptions.onPoolCreated(pool)

    // `emit('error')` without a listener throws, and from a socket event that stops the process
    expect(() => pool.emit('error', new Error('terminating connection due to administrator command'))).not.toThrow()
    expect(warn).toHaveBeenCalledWith('Lost an idle database connection: terminating connection due to administrator command')
    warn.mockRestore()
  })
})
