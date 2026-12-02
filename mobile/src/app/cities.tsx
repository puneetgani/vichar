import * as Location from 'expo-location';
import { router } from 'expo-router';
import { LocateFixed, Search } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, ErrorText, ScreenHeader } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useCity } from '@/lib/city';
import { useCities } from '@/lib/queries';
import { colors, fonts } from '@/lib/theme';

const POPULAR_CITIES = ['Pune', 'Bengaluru', 'Noida', 'Hyderabad', 'Gurugram', 'Mumbai', 'Chennai', 'Kolkata'];

function poolCount(count: number) {
  if (count === 0) return 'No pools yet';
  return count === 1 ? '1 pool' : `${count} pools`;
}

function CityTile({
  name,
  count,
  selected,
  onPress,
}: {
  name: string;
  count: number;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.tile, selected && styles.tileSelected]}>
      <Text numberOfLines={1} style={styles.tileName}>
        {name}
      </Text>
      <Text style={styles.tileCount}>{poolCount(count)}</Text>
    </Pressable>
  );
}

export default function Cities() {
  const { city, setCity } = useCity();
  const citiesQuery = useCities();
  const cities = citiesQuery.data ?? [];
  const [selected, setSelected] = useState(city);
  const [search, setSearch] = useState('');
  const [locating, setLocating] = useState(false);
  const [locationError, setError] = useState<string | null>(null);
  const error =
    locationError ?? (citiesQuery.error instanceof ApiError ? citiesQuery.error.message : citiesQuery.error ? 'Could not load cities.' : null);

  function countFor(name: string) {
    return cities.find((item) => item.city.toLowerCase() === name.toLowerCase())?.pool_count ?? 0;
  }

  async function useCurrentLocation() {
    setLocating(true);
    setError(null);
    try {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) {
        setError('Allow location access in Settings, or choose a city below.');
        return;
      }
      const { coords } = await Location.getCurrentPositionAsync();
      const [place] = await Location.reverseGeocodeAsync(coords);
      if (place?.city) setSelected(place.city);
      else setError('Could not work out your city. Choose one below.');
    } catch {
      setError('Could not get your location. Choose a city below.');
    } finally {
      setLocating(false);
    }
  }

  function apply() {
    setCity(selected);
    router.back();
  }

  const extras = cities.map((item) => item.city).filter((name) => !POPULAR_CITIES.some((popular) => popular.toLowerCase() === name.toLowerCase()));
  const term = search.trim().toLowerCase();
  const names = [...POPULAR_CITIES, ...extras].filter((name) => name.toLowerCase().includes(term));
  const total = cities.reduce((sum, item) => sum + item.pool_count, 0);

  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader close title="Choose a city" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.search}>
          <Search color={colors.primary} size={20} />
          <TextInput
            accessibilityLabel="Search for your city"
            onChangeText={setSearch}
            placeholder="Search for your city"
            placeholderTextColor={colors.muted}
            style={styles.searchInput}
            value={search}
          />
        </View>
        <Pressable accessibilityRole="button" disabled={locating} onPress={useCurrentLocation} style={styles.locate}>
          {locating ? <ActivityIndicator color={colors.primary} /> : <LocateFixed color={colors.primary} size={22} />}
          <View>
            <Text style={styles.locateTitle}>Use my current location</Text>
            <Text style={styles.locateSub}>Show pools near you first</Text>
          </View>
        </Pressable>
        <ErrorText message={error} />
        <Text style={styles.section}>POPULAR CITIES</Text>
        <View style={styles.grid}>
          {!term && (
            <CityTile count={total} name="All cities" onPress={() => setSelected(null)} selected={selected === null} />
          )}
          {names.map((name) => (
            <CityTile
              count={countFor(name)}
              key={name}
              name={name}
              onPress={() => setSelected(name)}
              selected={selected?.toLowerCase() === name.toLowerCase()}
            />
          ))}
        </View>
        {names.length === 0 && (
          <Text style={styles.empty}>No pools in “{search.trim()}” yet. Start one from the + button.</Text>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Button label={selected ? `Show pools in ${selected}` : 'Show pools in all cities'} onPress={apply} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 14, padding: 16 },
  search: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  searchInput: { color: colors.text, flex: 1, fontFamily: fonts.regular, fontSize: 16, minHeight: 48 },
  locate: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingBottom: 14,
  },
  locateTitle: { color: colors.primary, fontFamily: fonts.bold, fontSize: 15 },
  locateSub: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13 },
  section: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    flexBasis: '30%',
    flexGrow: 1,
    gap: 3,
    justifyContent: 'center',
    minHeight: 72,
    paddingHorizontal: 6,
  },
  tileSelected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  tileName: { color: colors.text, fontFamily: fonts.bold, fontSize: 14.5 },
  tileCount: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12 },
  empty: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21, textAlign: 'center' },
  footer: { padding: 16 },
});
