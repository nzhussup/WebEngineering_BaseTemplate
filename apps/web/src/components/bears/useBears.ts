import { useEffect, useRef, useState } from 'react';
import { fetchBear, fetchBears } from '../../api/bears.ts';
import type { Bear } from '../../types.ts';

export type BearLoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'empty' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'success'; readonly bears: readonly Bear[] };

export type BearDetailState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'success'; readonly bear: Bear };

export function useBears(): { state: BearLoadState; reload: () => void } {
  const [state, setState] = useState<BearLoadState>({ status: 'loading' });
  const [request, setRequest] = useState(0);
  const currentRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    currentRequest.current = controller;
    let active = true;
    const isCurrent = (): boolean => active && !controller.signal.aborted;
    setState({ status: 'loading' });
    async function load(): Promise<void> {
      try {
        const data = await fetchBears(controller.signal);
        if (!isCurrent()) return;
        if (data.length === 0) {
          setState({ status: 'empty' });
          return;
        }
        setState({ status: 'success', bears: data });
      } catch (error) {
        if (!isCurrent()) return;
        console.error('Bear list could not be loaded:', error);
        setState({
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Could not load bear information. Try again.',
        });
      }
    }
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [request]);
  function reload(): void {
    currentRequest.current?.abort();
    setState({ status: 'loading' });
    setRequest((previous) => previous + 1);
  }
  return { state, reload };
}

export function useBear(id: string | undefined): {
  state: BearDetailState;
  reload: () => void;
} {
  const [state, setState] = useState<BearDetailState>({ status: 'loading' });
  const [request, setRequest] = useState(0);
  const currentRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    currentRequest.current = controller;
    let active = true;
    setState({ status: 'loading' });

    async function load(): Promise<void> {
      if (id === undefined) {
        setState({ status: 'error', message: 'Bear not found.' });
        return;
      }
      try {
        const bear = await fetchBear(id, controller.signal);
        if (active && !controller.signal.aborted) {
          setState({ status: 'success', bear });
        }
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        console.error('Bear could not be loaded:', error);
        setState({
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Could not load the bear. Try again.',
        });
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [id, request]);

  function reload(): void {
    currentRequest.current?.abort();
    setState({ status: 'loading' });
    setRequest((previous) => previous + 1);
  }

  return { state, reload };
}
