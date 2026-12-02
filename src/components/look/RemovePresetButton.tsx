import { Pressable } from '@components/ui';
import { colors } from '@lib/ui/colors';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import IconClose from '../../assets/images/icon_close.svg';

export const REMOVE_BUTTON_SIZE = 22;
// 22 + 11 + 11 = 44 point target without growing the circle.
const HIT_SLOP = { top: 11, bottom: 11, left: 11, right: 11 };

type RemovePresetButtonProps = {
  onPress: () => void;
};

export function RemovePresetButton({ onPress }: RemovePresetButtonProps) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      style={({ pressed }) => [
        styles.button,
        focused && styles.focused,
        pressed && styles.pressed,
      ]}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      hitSlop={HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel="Remove custom preset"
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <IconClose width={18} height={18} color={colors.white} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: REMOVE_BUTTON_SIZE,
    height: REMOVE_BUTTON_SIZE,
    borderRadius: REMOVE_BUTTON_SIZE / 2,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    backgroundColor: colors.photoControlScrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Same accent as the focused Upload preset tile.
  focused: {
    borderColor: colors.accent,
  },
  pressed: {
    opacity: 0.8,
  },
});
