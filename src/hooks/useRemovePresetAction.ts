import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Wraps the picker's remove action. `removePreset` resolves true once the
 * preset is gone and the selection has moved; `onRemoved` then runs after that
 * commit, so focus lands on a tile that already exists and is focusable.
 * `removePreset` owns its errors and must not reject.
 */
export function useRemovePresetAction(
  removePreset: (() => Promise<boolean>) | undefined,
  onRemoved: () => void,
): (() => void) | undefined {
  const [removedCount, setRemovedCount] = useState(0);
  const onRemovedRef = useRef(onRemoved);
  onRemovedRef.current = onRemoved;

  useEffect(() => {
    if (removedCount > 0) {
      onRemovedRef.current();
    }
  }, [removedCount]);

  const handleRemove = useCallback(() => {
    removePreset?.().then(removed => {
      if (removed) {
        setRemovedCount(count => count + 1);
      }
    });
  }, [removePreset]);

  return removePreset ? handleRemove : undefined;
}
