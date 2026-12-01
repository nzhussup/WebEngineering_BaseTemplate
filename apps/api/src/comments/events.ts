import { randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';

type EventName = 'comment.created' | 'comment.deleted';
interface CommentEvent {
  readonly sequence: number;
  readonly bearId: string;
  readonly name: EventName;
  readonly commentId: string;
}

export class CommentEvents {
  private readonly epoch = randomUUID();
  private readonly history: CommentEvent[] = [];
  private readonly subscribers = new Map<PassThrough, string>();
  private sequence = 0;

  public publish(bearId: string, name: EventName, commentId: string): void {
    const event = { sequence: ++this.sequence, bearId, name, commentId };
    this.history.push(event);
    if (this.history.length > 256) this.history.shift();
    for (const [stream, subscribedBear] of this.subscribers) {
      if (subscribedBear === bearId) this.writeEvent(stream, event);
    }
  }

  public subscribe(bearId: string, lastId: string | undefined): PassThrough {
    const stream = new PassThrough();
    this.subscribers.set(stream, bearId);
    const heartbeat = setInterval(() => {
      this.write(stream, ': heartbeat\n\n');
    }, 15_000);
    stream.once('close', () => {
      clearInterval(heartbeat);
      this.subscribers.delete(stream);
    });

    const prefix = this.epoch + ':';
    const position =
      lastId?.startsWith(prefix) === true
        ? Number(lastId.slice(prefix.length))
        : NaN;
    const oldest = this.history[0]?.sequence ?? this.sequence + 1;
    this.write(stream, 'retry: 1000\n\n');
    if (
      !Number.isSafeInteger(position) ||
      position < oldest - 1 ||
      position > this.sequence
    ) {
      this.write(
        stream,
        `id: ${prefix}${this.sequence}\nevent: comments.reset\ndata: {}\n\n`
      );
    } else {
      for (const event of this.history) {
        if (event.bearId === bearId && event.sequence > position)
          this.writeEvent(stream, event);
      }
    }
    return stream;
  }

  public close(): void {
    for (const stream of this.subscribers.keys()) stream.destroy();
  }

  private writeEvent(stream: PassThrough, event: CommentEvent): void {
    this.write(
      stream,
      `id: ${this.epoch}:${event.sequence}\nevent: ${event.name}\ndata: ${JSON.stringify({ id: event.commentId })}\n\n`
    );
  }

  private write(stream: PassThrough, frame: string): void {
    if (!stream.destroyed && !stream.write(frame)) stream.destroy();
  }
}
