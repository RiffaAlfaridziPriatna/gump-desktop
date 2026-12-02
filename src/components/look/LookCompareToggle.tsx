import { Pressable } from '@components/ui';
import { colors } from '@lib/ui/colors';
import { fonts } from '@lib/ui/typography';
import { StyleSheet, Text, View } from 'react-native';

type LookCompareToggleProps = {
  showAfter: boolean;
  onChange: (showAfter: boolean) => void;
};

const SEGMENTS = [
  { after: false, label: 'Before' },
  { after: true, label: 'After' },
] as const;

export function LookCompareToggle({
  showAfter,
  onChange,
}: LookCompareToggleProps) {
  return (
    <View style={styles.row} accessibilityRole="tablist"
      accessibilityLabel="Compare before and after"
    >
      {SEGMENTS.map(segment => {
        const selected = segment.after === showAfter;
        return (
          <Pressable
            key={segment.label}
            style={({ pressed }) => [
              styles.segment,
              selected ? styles.segmentSelected : styles.segmentIdle,
              pressed && styles.pressed,
            ]}
            onPress={() => onChange(segment.after)}
            hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
            accessibilityRole="tab"
            accessibilityLabel={segment.label}
            accessibilityState={{ selected }}
          >
            <Text numberOfLines={1} style={styles.label}>
              {segment.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: 28,
    backgroundColor: colors.photoControlScrim,
  },
  // The scrim keeps both labels readable over the light preview bars.
  // Border is always on (transparent when idle) so width stays stable and
  // "Before" does not wrap when unselected.
  // Fixed height + tight lineHeight: a tall line box sinks text on Windows.
  segment: {
    width: 67,
    height: 30,
    borderRadius: 24,
    paddingHorizontal: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentIdle: {
    borderColor: 'transparent',
  },
  segmentSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  label: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 18,
    color: colors.white,
  },
  pressed: {
    opacity: 0.8,
  },
});
