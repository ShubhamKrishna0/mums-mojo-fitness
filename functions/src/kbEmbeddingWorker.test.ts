jest.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({}),
  FieldValue: {
    serverTimestamp: () => 'timestamp',
    delete: () => 'delete',
    vector: (values: number[]) => ({ toArray: () => values }),
  },
}));
jest.mock('firebase-functions/v2/firestore', () => ({
  onDocumentWritten: (_options: unknown, handler: unknown) => handler,
}));
jest.mock('firebase-functions/v2/https', () => ({
  onCall: (_options: unknown, handler: unknown) => handler,
}));
jest.mock('./utils/admin', () => ({ ensureAdmin: jest.fn() }));
jest.mock('./utils/embeddings', () => ({ embedText: jest.fn() }));

import { ensureChunkEmbedding } from './kbEmbeddingWorker';
import { embedText } from './utils/embeddings';

const run = ensureChunkEmbedding as unknown as (event: unknown) => Promise<void>;
const embed = embedText as jest.MockedFunction<typeof embedText>;
type Data = Record<string, unknown>;

function event(before: Data | undefined, after: Data | undefined, update = jest.fn()) {
  return {
    data: {
      before: { exists: !!before, data: () => before },
      after: { exists: !!after, data: () => after, ref: { path: 'kb_chunks/test', update } },
    },
  };
}

describe('ensureChunkEmbedding Firestore feedback prevention', () => {
  beforeEach(() => jest.clearAllMocks());

  it('pauses without calling AI or writing another Firestore event', async () => {
    const original = process.env.KB_EMBEDDING_PAUSED;
    const update = jest.fn();
    process.env.KB_EMBEDDING_PAUSED = 'true';
    try {
      await run(event(undefined, { text: 'New input', embeddingStatus: 'pending' }, update));
      expect(embed).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    } finally {
      if (original === undefined) delete process.env.KB_EMBEDDING_PAUSED;
      else process.env.KB_EMBEDDING_PAUSED = original;
    }
  });

  it('attempts a failed input once and ignores both resulting status events', async () => {
    embed.mockRejectedValue(new Error('Gemini API disabled'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    let data: Data = { text: 'Event details', embeddingStatus: 'pending' };
    const followups: unknown[] = [];
    const update = jest.fn(async (patch: Data) => {
      const before = data;
      data = { ...data, ...patch };
      followups.push(event(before, data, update));
    });
    try {
      await run(event(undefined, data, update));
      for (const followup of followups) await run(followup);
      expect(embed).toHaveBeenCalledTimes(1);
      expect(update).toHaveBeenCalledTimes(2);
      expect(data.embeddingStatus).toBe('error');
    } finally { log.mockRestore(); }
  });

  it('marks empty input skipped once without starting a feedback loop', async () => {
    let data: Data = { text: '', embeddingStatus: 'pending' };
    const followups: unknown[] = [];
    const update = jest.fn(async (patch: Data) => {
      const before = data;
      data = { ...data, ...patch };
      followups.push(event(before, data, update));
    });
    await run(event(undefined, data, update));
    for (const followup of followups) await run(followup);
    expect(embed).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(2);
    expect(data.embeddingStatus).toBe('skipped');
  });

  it.each(['error', 'skipped', { state: 'ERROR' }, { status: 'PENDING' }])(
    'ignores extension or metadata-only writes with status %p', async status => {
      const update = jest.fn();
      await run(event(
        { text: 'Same input', embeddingStatus: 'error' },
        { text: 'Same input', embeddingStatus: status, embeddingUpdatedAt: 'new' }, update,
      ));
      expect(embed).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    },
  );

  it('processes changed input after a previous failure', async () => {
    embed.mockResolvedValue([0.1]);
    const update = jest.fn();
    await run(event(
      { text: 'Old input', embeddingStatus: 'error' },
      { text: 'New input', embeddingStatus: 'pending' }, update,
    ));
    expect(embed).toHaveBeenCalledWith('New input');
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ embeddingStatus: 'ready' }));
  });

  it('allows an explicit retry of the same input', async () => {
    embed.mockResolvedValue([0.1]);
    await run(event(
      { text: 'Same input', embeddingStatus: 'error' },
      { text: 'Same input', embeddingStatus: 'pending' },
    ));
    expect(embed).toHaveBeenCalledTimes(1);
  });

  it('ignores deleted documents', async () => {
    await run(event({ text: 'Removed' }, undefined));
    expect(embed).not.toHaveBeenCalled();
  });
});
