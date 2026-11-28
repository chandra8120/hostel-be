import { Link } from 'expo-router';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../theme';
import { origin, roles, type Role } from '../website';

const destinations: { role: Role; description: string }[] = [
  { role: 'student', description: 'Check your room, fees, meals and hostel notices.' },
  { role: 'admin', description: 'Manage students, rooms, payments and announcements.' },
];

export default function Home() {
  return <SafeAreaView style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Image source={require('../../assets/icon.png')} style={styles.icon} />
        <Text accessibilityRole="header" style={styles.title}>Hostel Manager</Text>
        <Text style={styles.subtitle}>Choose your workspace</Text>
      </View>
      {!origin && <View style={styles.configuration}>
        <Text style={styles.configurationTitle}>Website setup pending</Text>
        <Text style={styles.description}>Configure the hosted website address before using this build.</Text>
      </View>}
      {destinations.map(({ role, description }) => <Link key={role} href={{ pathname: '/workspace/[role]', params: { role } }} asChild>
        <Pressable accessibilityRole="link" style={({ pressed }) => [styles.destination, pressed && styles.pressed]}>
          <View style={styles.destinationText}>
            <Text style={styles.destinationTitle}>{roles[role].title}</Text>
            <Text style={styles.description}>{description}</Text>
          </View>
          <Text importantForAccessibility="no" style={styles.arrow}>›</Text>
        </Pressable>
      </Link>)}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, width: '100%', maxWidth: 540, alignSelf: 'center', justifyContent: 'center', gap: 14, padding: 20 },
  hero: { backgroundColor: colors.green, borderRadius: 24, gap: 10, padding: 24, marginBottom: 8 },
  icon: { width: 56, height: 56, borderRadius: 14, marginBottom: 6 },
  title: { color: '#FFFFFF', fontSize: 31, fontWeight: '800' },
  subtitle: { color: '#E3F0E7', fontSize: 16 },
  destination: { flexDirection: 'row', alignItems: 'center', minHeight: 90, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  pressed: { backgroundColor: colors.mint },
  destinationText: { flex: 1, gap: 5 },
  destinationTitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  description: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  arrow: { color: colors.green, fontSize: 29 },
  configuration: { padding: 14, backgroundColor: '#FAEDCE', borderRadius: 12, gap: 3 },
  configurationTitle: { color: '#6C491A', fontSize: 15, fontWeight: '700' },
});
