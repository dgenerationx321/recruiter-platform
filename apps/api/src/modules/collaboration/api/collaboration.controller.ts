import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  type CommentThread,
  type CreateTaskRequest,
  CreateTaskRequestSchema,
  type ListCommentsQuery,
  ListCommentsQuerySchema,
  type ListTasksQuery,
  ListTasksQuerySchema,
  type PersonRef,
  type PostCommentRequest,
  PostCommentRequestSchema,
  type TaskItem,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { CommentsUseCase } from '../application/comments.usecase';
import { TasksUseCase } from '../application/tasks.usecase';

const id = new ZodPipe(UlidSchema);

/**
 * FR-REC-15: our team's tasks. Signed-in internal users only (checked in the use case); what a
 * task may be about is checked against each subject's own access rules.
 */
@Controller('internal/tasks')
export class TasksController {
  constructor(private readonly tasks: TasksUseCase) {}

  @Get()
  list(@Query(new ZodPipe(ListTasksQuerySchema)) query: ListTasksQuery): Promise<TaskItem[]> {
    return this.tasks.list(query);
  }

  @Get('assignees')
  assignees(): Promise<PersonRef[]> {
    return this.tasks.assignees();
  }

  @Post()
  create(@Body(new ZodPipe(CreateTaskRequestSchema)) body: CreateTaskRequest): Promise<TaskItem> {
    return this.tasks.create(body);
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  complete(@Param('id', id) taskId: string): Promise<TaskItem> {
    return this.tasks.setStatus(taskId, 'done');
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  reopen(@Param('id', id) taskId: string): Promise<TaskItem> {
    return this.tasks.setStatus(taskId, 'open');
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@Param('id', id) taskId: string): Promise<TaskItem> {
    return this.tasks.setStatus(taskId, 'cancelled');
  }
}

/**
 * FR-PLT-06, FR-CLI-11: comments for our team and for clients (shared threads on their own jobs
 * and submitted applications). Access is checked per subject in the use case.
 */
@Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsUseCase) {}

  @Get(['internal/comments', 'client/comments'])
  thread(
    @Query(new ZodPipe(ListCommentsQuerySchema)) query: ListCommentsQuery,
  ): Promise<CommentThread> {
    return this.comments.thread(query);
  }

  @Post(['internal/comments', 'client/comments'])
  post(
    @Body(new ZodPipe(PostCommentRequestSchema)) body: PostCommentRequest,
  ): Promise<CommentThread> {
    return this.comments.post(body);
  }

  @Delete(['internal/comments/:id', 'client/comments/:id'])
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', id) commentId: string): Promise<void> {
    return this.comments.remove(commentId);
  }
}
