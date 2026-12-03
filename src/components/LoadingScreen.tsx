import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

// Full-screen start-up artwork shown while the app checks who is signed in.
// Used instead of a spinner so the first screen matches the app's logo on every Android version.
export default function LoadingScreen() {
  return (
    <View style={styles.root}>
      <Image
        source={require('../../assets/loading-screen.png')}
        style={styles.image}
        resizeMode="cover"
        accessibilityLabel="Daily Expense Diary is loading"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0E162A' },
  image: { width: '100%', height: '100%' },
});
