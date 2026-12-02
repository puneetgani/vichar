import { AccessibilityInfo, LayoutAnimation } from 'react-native';

let reduceMotion = false;

AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
  reduceMotion = enabled;
});
AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
  reduceMotion = enabled;
});

export function prefersReducedMotion() {
  return reduceMotion;
}

export function animateLayout() {
  if (!reduceMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
}
