import { Entity, ManyToOne, Index } from '@mikro-orm/decorators/legacy'

import { Identified } from './identified.entity'
import { SchemaField } from './schema-field.entity'
import { VerificationTemplate } from './verification-template.entity'

@Entity()
export class VerificationTemplateField extends Identified {
  @ManyToOne(() => VerificationTemplate, { nullable: false, updateRule: 'cascade' })
  @Index()
  public template!: VerificationTemplate

  @ManyToOne(() => SchemaField, { nullable: false, updateRule: 'cascade' })
  @Index()
  public schemaField!: SchemaField

  public constructor(props: Partial<VerificationTemplateField>) {
    super()
    Object.assign(this, props)
  }
}
