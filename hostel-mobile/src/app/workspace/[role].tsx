import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { colors } from '../../theme';
import { navigationTarget, roles, workspaceUrl, type Role } from '../../website';

export default function Workspace() {
  const params = useLocalSearchParams<{ role: string; branch?: string }>();
  const role: Role | undefined = params.role === 'student' || params.role === 'admin' ? params.role : undefined;
  const branch = typeof params.branch === 'string' ? params.branch : undefined;
  const router = useRouter();
  const browser = useRef<WebView>(null);
  const canGoBack = useRef(false);
  const rendererStopped = useRef(false);
  const [page, setPage] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const uri = useMemo(() => role ? workspaceUrl(role, branch) : null, [role, branch]);
  const source = useMemo(() => uri ? { uri } : undefined, [uri]);

  const goBack = useCallback(() => {
    if (canGoBack.current && !error) browser.current?.goBack();
    else if (router.canGoBack()) router.back();
    else router.replace('/');
    return true;
  }, [error, router]);

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => subscription.remove();
  }, [goBack]));

  function retry() {
    setError('');
    setProgress(0);
    if (rendererStopped.current) {
      rendererStopped.current = false;
      canGoBack.current = false;
      setReloadKey(value => value + 1);
    } else browser.current?.reload();
  }

  function openExternal(url: string) {
    Linking.openURL(url).catch(() => Alert.alert('Unable to open link', 'This device could not open the link.'));
  }

  return <SafeAreaView style={styles.screen}>
    <View style={styles.toolbar}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={styles.control} onPress={goBack}>
        <Text style={styles.symbol}>‹</Text>
      </Pressable>
      <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>{role ? roles[role].title : 'Hostel Manager'}</Text>
      {uri && <Pressable accessibilityRole="button" accessibilityLabel="Reload page" style={styles.control}
        onPress={() => error ? retry() : browser.current?.reload()}><Text style={styles.symbol}>↻</Text></Pressable>}
      {uri && <Pressable accessibilityRole="button" accessibilityLabel="Open in browser" style={styles.control}
        onPress={() => openExternal(page || uri)}><Text style={styles.symbol}>↗</Text></Pressable>}
    </View>

    {uri && !error && progress < 1 && <View accessible accessibilityLabel="Loading website" style={styles.loading}>
      <ActivityIndicator color={colors.green} size="small" />
    </View>}
    {(!uri || error) && <View style={styles.empty}>
      <Text accessibilityRole="header" style={styles.emptyTitle}>{error ? 'Page unavailable' : 'Website setup pending'}</Text>
      <Text style={styles.emptyBody}>{error || 'Set the HTTPS website address in the Expo build configuration.'}</Text>
      {uri && <Pressable accessibilityRole="button" style={styles.retry} onPress={retry}>
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>}
    </View>}
    {uri && <WebView key={reloadKey} ref={browser} source={source} style={[styles.web, Boolean(error) && styles.hidden]}
      originWhitelist={['*']} mixedContentMode="never" allowFileAccess={false}
      javaScriptEnabled domStorageEnabled sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
      setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={request => {
        const target = navigationTarget(request.url);
        if (target === 'external') openExternal(request.url);
        return target === 'internal';
      }}
      onNavigationStateChange={state => {
        canGoBack.current = state.canGoBack;
        if (state.url !== 'about:blank' && navigationTarget(state.url) === 'internal') setPage(state.url);
      }}
      onLoadStart={() => setProgress(0)}
      onLoadProgress={event => setProgress(event.nativeEvent.progress)}
      onLoadEnd={() => setProgress(1)}
      onError={() => setError('Check your internet connection and try again.')}
      onRenderProcessGone={() => {
        rendererStopped.current = true;
        setError('The website view stopped. Try opening it again.');
      }}
    />}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  toolbar: { flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingHorizontal: 7, borderBottomWidth: 1, borderBottomColor: colors.border },
  control: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  symbol: { color: colors.green, fontSize: 25 },
  title: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: '700' },
  loading: { paddingVertical: 5 },
  web: { flex: 1, backgroundColor: colors.surface },
  hidden: { display: 'none' },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 12, backgroundColor: colors.background },
  emptyTitle: { color: colors.ink, fontSize: 23, fontWeight: '700', textAlign: 'center' },
  emptyBody: { color: colors.muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  retry: { backgroundColor: colors.green, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10 },
  retryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
