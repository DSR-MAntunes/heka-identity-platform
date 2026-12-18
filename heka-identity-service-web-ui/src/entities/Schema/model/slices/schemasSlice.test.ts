import { schemasActions, schemasReducer } from './schemasSlice';
import { getDemoSchemaList } from '../services/getDemoSchemaList';
import { getSchemaList } from '../services/getSchemaList';
import { Schema } from '../types/schema';

const initial = () => schemasReducer(undefined, { type: '@@INIT' });

const schema = (id: string) => ({ id, name: id }) as Schema;

describe('schemasSlice schema list', () => {
  test('keeps the list of the latest filter when an older answer arrives last', () => {
    // Active, then Hidden: the slow Active answer lands after the Hidden one
    let state = schemasReducer(
      initial(),
      getSchemaList.pending('req-active', { isHidden: false }),
    );
    state = schemasReducer(
      state,
      getSchemaList.pending('req-hidden', { isHidden: true }),
    );
    state = schemasReducer(
      state,
      getSchemaList.fulfilled([schema('hidden')], 'req-hidden', {
        isHidden: true,
      }),
    );
    state = schemasReducer(
      state,
      getSchemaList.fulfilled([schema('active')], 'req-active', {
        isHidden: false,
      }),
    );

    expect(state.schemas).toEqual([schema('hidden')]);
    expect(state.isLoading).toBe(false);
  });

  test('stays loading until the latest request answers', () => {
    let state = schemasReducer(
      initial(),
      getSchemaList.pending('req-1', { isHidden: false }),
    );
    state = schemasReducer(
      state,
      getSchemaList.pending('req-2', { isHidden: true }),
    );
    state = schemasReducer(
      state,
      getSchemaList.fulfilled([schema('old')], 'req-1', { isHidden: false }),
    );

    expect(state.schemas).toBeUndefined();
    expect(state.isLoading).toBe(true);
  });

  test('keeps the answer of a request sent before a reset', () => {
    // The demo page resets the wizard state when it mounts, after its schema step has asked
    // for the list: React runs a child's effects before its parent's
    let state = schemasReducer(
      initial(),
      getDemoSchemaList.pending('req-demo', undefined),
    );
    state = schemasReducer(state, schemasActions.reset());
    state = schemasReducer(
      state,
      getDemoSchemaList.fulfilled([schema('demo')], 'req-demo', undefined),
    );

    expect(state.schemas).toEqual([schema('demo')]);
  });

  test('still drops an older answer when a newer request follows a reset', () => {
    let state = schemasReducer(
      initial(),
      getSchemaList.pending('req-1', { isHidden: false }),
    );
    state = schemasReducer(state, schemasActions.reset());
    state = schemasReducer(
      state,
      getSchemaList.pending('req-2', { isHidden: false }),
    );
    state = schemasReducer(
      state,
      getSchemaList.fulfilled([schema('old')], 'req-1', { isHidden: false }),
    );

    expect(state.schemas).toBeUndefined();
    expect(state.isLoading).toBe(true);
  });
});
