import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { NotFoundView } from '@/components/notFound';
import { Button, ErrorText } from '@/components/ui';
import { api } from '@/lib/api';
import { parseShareCode } from '@/lib/params';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';

export default function JoinLink() {
  const code = parseShareCode(useLocalSearchParams().code);
  const { loading, token } = useSession();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!token || !code) return;
    api
      .previewPool(code)
      .then((pool) => router.replace({ pathname: '/pools/[id]', params: { id: pool.id } }))
      .catch(() => setFailed(true));
  }, [code, token]);

  if (!code) return <NotFoundView />;
  if (loading) return null;
  if (!token) return <Redirect href={{ pathname: '/sign-in', params: { code } }} />;

  return (
    <View style={styles.screen}>
      {failed ? (
        <>
          <ErrorText message="This link doesn't match a pool." />
          <Button label="See all pools" onPress={() => router.replace('/')} variant="secondary" />
        </>
      ) : (
        <ActivityIndicator color={colors.primary} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { alignItems: 'center', flex: 1, gap: 16, justifyContent: 'center', padding: 24 },
});
