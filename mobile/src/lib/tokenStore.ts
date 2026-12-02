import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// SecureStore has no web implementation, and the web build is for local previews.
const web = Platform.OS === 'web';

export const tokenStore = {
  get: async (key: string) => (web ? localStorage.getItem(key) : SecureStore.getItemAsync(key)),
  set: async (key: string, value: string) =>
    web ? localStorage.setItem(key, value) : SecureStore.setItemAsync(key, value),
  remove: async (key: string) => (web ? localStorage.removeItem(key) : SecureStore.deleteItemAsync(key)),
};
