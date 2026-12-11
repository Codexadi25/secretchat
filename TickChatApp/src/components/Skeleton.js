import React, { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { C, styles } from '../theme';

export function SkeletonBox({ width = '100%', height = 16, radius = 8, style }) {
  const opacity = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.75, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.35, duration: 700, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, []);
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: '#232A3F', opacity }, style]} />;
}

export function PostSkeleton() {
  return (
    <View style={[styles.card, { marginBottom: 14 }]}>
      <View style={[styles.row, { marginBottom: 10 }]}>
        <SkeletonBox width={34} height={34} radius={17} />
        <View style={{ flex: 1, gap: 6 }}>
          <SkeletonBox width="45%" height={12} />
          <SkeletonBox width="28%" height={10} />
        </View>
      </View>
      <SkeletonBox width="100%" height={220} radius={14} />
    </View>
  );
}
