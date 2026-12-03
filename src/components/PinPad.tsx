import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PIN_LENGTH } from '../security/appLock';
import { Palette } from '../theme/colors';
import { useTheme } from '../theme/ThemeContext';

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  length?: number;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'];

// On-screen keypad with one dot per digit. Works with touch and mouse.
export default function PinPad({ value, onChange, disabled = false, length = PIN_LENGTH }: Props) {
  const { palette: c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);

  function press(digit: string) {
    if (disabled || value.length >= length) return;
    onChange(value + digit);
  }

  function backspace() {
    if (!disabled) onChange(value.slice(0, -1));
  }

  return (
    <View>
      <View style={styles.dots} accessibilityLabel={`${value.length} of ${length} digits entered`}>
        {Array.from({ length }, (_, i) => (
          <View key={i} style={[styles.dot, i < value.length && styles.dotFilled]} />
        ))}
      </View>
      <View style={styles.grid}>
        {KEYS.map((key, i) => {
          if (key === '') return <View key={i} style={styles.keySpacer} />;
          if (key === 'back') {
            return (
              <TouchableOpacity
                key={i}
                style={styles.key}
                onPress={backspace}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel="Delete last digit"
              >
                <Ionicons name="backspace-outline" size={24} color={c.text} />
              </TouchableOpacity>
            );
          }
          return (
            <TouchableOpacity
              key={i}
              style={styles.key}
              onPress={() => press(key)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`Digit ${key}`}
            >
              <Text style={styles.keyText}>{key}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    dots: { flexDirection: 'row', justifyContent: 'center', gap: 14, marginBottom: 24 },
    dot: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 1.5,
      borderColor: c.textMuted,
    },
    dotFilled: { backgroundColor: c.primary, borderColor: c.primary },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      width: 264,
      alignSelf: 'center',
      justifyContent: 'space-between',
      rowGap: 12,
    },
    key: {
      width: 76,
      height: 64,
      borderRadius: 16,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    keySpacer: { width: 76, height: 64 },
    keyText: { fontSize: 24, fontWeight: '600', color: c.text },
  });
}
