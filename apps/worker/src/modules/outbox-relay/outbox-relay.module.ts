import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@recruit/contracts';
import { OutboxRelayService } from './application/outbox-relay.service';
import { OutboxRepository } from './infra/outbox.repository';

@Module({
  imports: [
    BullModule.registerQueue(
      { name: QUEUES.notifications },
      { name: QUEUES.searchIndex },
      { name: QUEUES.resumeParse },
      { name: QUEUES.importsExports },
      { name: QUEUES.screening },
      { name: QUEUES.webhooks },
      { name: QUEUES.calendarSync },
    ),
  ],
  providers: [OutboxRepository, OutboxRelayService],
  exports: [OutboxRelayService],
})
export class OutboxRelayModule {}
