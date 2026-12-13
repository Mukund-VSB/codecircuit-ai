import { useStorageScope } from './accountContext'
import { useCallback, useEffect, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'

type Snapshot<T> = {
  value: T
  changed: boolean
  loadError: string
}

function loadSnapshot<T>(
  key: string,
  initialValue: T,
  validate: (value: unknown) => value is T,
): Snapshot<T> {
  try {
    const stored = window.localStorage.getItem(key)

    if (stored === null) {
      return {
        value: initialValue,
        changed: false,
        loadError: '',
      }
    }

    const parsed: unknown = JSON.parse(stored)

    if (!validate(parsed)) {
      return {
        value: initialValue,
        changed: false,
        loadError:
          'Saved data could not be read. Defaults are shown. ' +
          'The stored data will only be replaced after you make a change.',
      }
    }

    return {
      value: parsed,
      changed: false,
      loadError: '',
    }
  } catch {
    return {
      value: initialValue,
      changed: false,
      loadError:
        'Browser storage could not be read. ' +
        'Keep a separate copy of important code.',
    }
  }
}

/**
 * Use a fixed storage key for each mounted instance.
 * Only validated data is restored.
 * Writes begin after the user changes the state.
 */
export function usePersistentState<T>(
  baseKey: string,
  initialValue: T,
  validate: (value: unknown) => value is T,
): [T, Dispatch<SetStateAction<T>>, string] {
  const key = useStorageScope() + baseKey
  const [snapshot, setSnapshot] = useState<Snapshot<T>>(() =>
    loadSnapshot(key, initialValue, validate),
  )

  const [storageError, setStorageError] = useState(snapshot.loadError)

  const setValue: Dispatch<SetStateAction<T>> = useCallback((update) => {
    setSnapshot((previous) => ({
      value:
        typeof update === 'function'
          ? (update as (value: T) => T)(previous.value)
          : update,
      changed: true,
      loadError: '',
    }))
  }, [])

  useEffect(() => {
    if (!snapshot.changed) {
      return
    }

    try {
      const serialized = JSON.stringify(snapshot.value)

      if (serialized === undefined) {
        throw new Error('State cannot be saved.')
      }

      window.localStorage.setItem(key, serialized)
      // Report the outcome of synchronizing with browser storage.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStorageError('')
    } catch {
      setStorageError(
        'Changes are available in this tab but could not be saved. ' +
        'Copy important code before closing or refreshing.',
      )
    }
  }, [key, snapshot.value, snapshot.changed])

  return [snapshot.value, setValue, storageError]
}