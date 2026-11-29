import { Injectable } from '@nestjs/common';
import { MasterErrors } from '../domain/master-errors';
import { MastersRepository } from '../infra/masters.repository';

/** Resolves the state a city is placed in; anything else is a field error on parentId. */
@Injectable()
export class StateResolver {
  constructor(private readonly repository: MastersRepository) {}

  async require(parentId: string): Promise<{ id: bigint; name: string }> {
    const parent = await this.repository.find('locations', BigInt(parentId));
    if (!parent || parent.kind !== 'state') {
      throw MasterErrors.invalidField('parentId', 'Choose a state from the list');
    }
    return { id: parent.id, name: parent.name };
  }
}
