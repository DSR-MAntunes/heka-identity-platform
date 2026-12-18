import { BaseEntity } from '@mikro-orm/core'
import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { v4 } from 'uuid'

// The database defaults match the columns the migrations create (see Migration20260818120000);
// the service always sets these values itself, the defaults only cover rows inserted with SQL.
@Entity({ abstract: true })
export abstract class CustomBaseEntity extends BaseEntity {
  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  public id = v4()

  @Property({ type: 'datetime', defaultRaw: 'now()' })
  public createdAt: Date = new Date()

  @Property({ onUpdate: () => new Date(), type: 'datetime', defaultRaw: 'now()' })
  public updatedAt: Date = new Date()
}
