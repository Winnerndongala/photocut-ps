import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  SafeAreaView,
  TextInput,
  Alert,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import * as FileSystem from 'expo-file-system';
import {
  Canvas,
  Image as SkiaImage,
  useImage,
  ColorMatrix,
  Group,
  Text as SkiaText,
  matchFont,
  useCanvasRef,
} from '@shopify/react-native-skia';
import Slider from '@react-native-community/slider';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const CANVAS_HEIGHT = SCREEN_HEIGHT * 0.56;

interface TextOverlay {
  id: string;
  text: string;
  x: number;
  y: number;
  color: string;
  size: number;
}

interface LayerItem {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
}

const PRESET_FILTERS: Record<string, number[]> = {
  normal: [
    1, 0, 0, 0, 0,
    0, 1, 0, 0, 0,
    0, 0, 1, 0, 0,
    0, 0, 0, 1, 0,
  ],
  bw: [
    0.33, 0.33, 0.33, 0, 0,
    0.33, 0.33, 0.33, 0, 0,
    0.33, 0.33, 0.33, 0, 0,
    0,    0,    0,    1, 0,
  ],
  darkDrill: [
    0.85, 0,    0,    0, -0.08,
    0,    0.85, 0,    0, -0.08,
    0,    0,    0.95, 0, -0.05,
    0,    0,    0,    1, 0,
  ],
  cinema: [
    1.15, 0.05, 0,    0, -0.02,
    0,    1.05, 0.05, 0, 0,
    -0.05, 0.05, 1.1, 0, 0.02,
    0,    0,    0,    1, 0,
  ],
};

export default function App() {
  const canvasRef = useCanvasRef();

  const [photoUri, setPhotoUri] = useState<string>(
    'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000'
  );
  const baseImage = useImage(photoUri);

  const font = matchFont({
    fontFamily: 'sans-serif',
    fontSize: 28,
    fontWeight: 'bold',
  });

  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(1);
  const [saturation, setSaturation] = useState(1);
  const [selectedFilter, setSelectedFilter] = useState<string>('normal');

  const [layers, setLayers] = useState<LayerItem[]>([
    { id: 'bg', name: 'Image Principale', visible: true, opacity: 1 },
    { id: 'txt', name: 'Calque Texte', visible: true, opacity: 1 },
  ]);
  const [textOverlays, setTextOverlays] = useState<TextOverlay[]>([
    { id: 't1', text: 'PHOTOCUT PS', x: 36, y: 80, color: '#FFFFFF', size: 28 },
  ]);
  const [newTextInput, setNewTextInput] = useState('');

  const [activeTool, setActiveTool] = useState<'adjust' | 'filters' | 'text' | 'layers'>('adjust');
  const [activeParam, setActiveParam] = useState<'brightness' | 'contrast' | 'saturation'>('brightness');
  const [showLayersPanel, setShowLayersPanel] = useState(false);

  const pickImageFromGallery = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission refusée', 'Autorisez l’accès aux photos pour importer une image.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  const addTextLayer = () => {
    const cleanText = newTextInput.trim();
    if (!cleanText) return;
    setTextOverlays((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        text: cleanText,
        x: 36,
        y: 120 + prev.length * 42,
        color: '#00E5FF',
        size: 26,
      },
    ]);
    setNewTextInput('');
  };

  const toggleLayer = (id: string) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l))
    );
  };

  const handleExport = async () => {
    try {
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission requise', 'Impossible d’enregistrer sans permission galerie.');
        return;
      }

      const imageSnapshot = canvasRef.current?.makeImageSnapshot();
      if (!imageSnapshot) {
        Alert.alert('Erreur', 'Impossible de capturer le canevas.');
        return;
      }

      const base64 = imageSnapshot.encodeToBase64();
      const fileUri = `${FileSystem.cacheDirectory}photocut_export_${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(fileUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });

      await MediaLibrary.saveToLibraryAsync(fileUri);
      Alert.alert('Exporté !', 'Votre création a été enregistrée dans la galerie.');
    } catch (e) {
      Alert.alert('Erreur export', 'Une erreur est survenue lors de l’exportation.');
    }
  };

  const activeColorMatrix = useMemo(() => {
    const s = saturation;
    const c = contrast;
    const b = brightness;
    const invSat = 1 - s;
    const R = 0.213 * invSat;
    const G = 0.715 * invSat;
    const B = 0.072 * invSat;
    const t = (1 - c) / 2 + b;

    return [
      c * (R + s), c * G,       c * B,       0, t,
      c * R,       c * (G + s), c * B,       0, t,
      c * R,       c * G,       c * (B + s), 0, t,
      0,           0,           0,           1, 0,
    ];
  }, [brightness, contrast, saturation]);

  const bgLayer = layers.find((l) => l.id === 'bg');
  const txtLayer = layers.find((l) => l.id === 'txt');

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      <View style={styles.topBar}>
        <TouchableOpacity style={styles.pillBtn} onPress={pickImageFromGallery}>
          <Text style={styles.pillBtnText}>🖼️ Galerie</Text>
        </TouchableOpacity>

        <Text style={styles.appTitle}>PhotoCut PS</Text>

        <TouchableOpacity style={styles.exportBtn} onPress={handleExport}>
          <Text style={styles.exportText}>Exporter</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.canvasWrapper}>
        <Canvas ref={canvasRef} style={styles.canvas}>
          {baseImage && bgLayer?.visible && (
            <Group opacity={bgLayer.opacity}>
              <SkiaImage
                image={baseImage}
                fit="contain"
                x={0}
                y={0}
                width={SCREEN_WIDTH}
                height={CANVAS_HEIGHT}
              >
                <ColorMatrix matrix={PRESET_FILTERS[selectedFilter] || PRESET_FILTERS.normal} />
                <ColorMatrix matrix={activeColorMatrix} />
              </SkiaImage>
            </Group>
          )}

          {txtLayer?.visible &&
            font &&
            textOverlays.map((item) => (
              <SkiaText
                key={item.id}
                x={item.x}
                y={item.y}
                text={item.text}
                font={font}
                color={item.color}
              />
            ))}
        </Canvas>

        <TouchableOpacity
          style={styles.layersBadge}
          onPress={() => setShowLayersPanel(!showLayersPanel)}
        >
          <Text style={styles.layersBadgeText}>📚 Calques</Text>
        </TouchableOpacity>

        {showLayersPanel && (
          <View style={styles.layersPanel}>
            <Text style={styles.panelTitle}>PILE DE CALQUES</Text>
            {layers.map((layer) => (
              <TouchableOpacity
                key={layer.id}
                style={styles.layerRow}
                onPress={() => toggleLayer(layer.id)}
              >
                <Text style={styles.layerEye}>{layer.visible ? '👁️' : '🚫'}</Text>
                <Text style={styles.layerLabel}>{layer.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <View style={styles.bottomSection}>
        {activeTool === 'adjust' && (
          <View style={styles.subPanel}>
            <View style={styles.paramRow}>
              {(['brightness', 'contrast', 'saturation'] as const).map((p) => (
                <TouchableOpacity
                  key={p}
                  onPress={() => setActiveParam(p)}
                  style={[styles.paramChip, activeParam === p && styles.paramChipActive]}
                >
                  <Text style={styles.paramChipText}>
                    {p === 'brightness' ? 'Luminosité' : p === 'contrast' ? 'Contraste' : 'Saturation'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Slider
              style={styles.slider}
              minimumValue={activeParam === 'brightness' ? -0.5 : 0}
              maximumValue={activeParam === 'brightness' ? 0.5 : 2}
              value={
                activeParam === 'brightness'
                  ? brightness
                  : activeParam === 'contrast'
                  ? contrast
                  : saturation
              }
              onValueChange={(v) => {
                if (activeParam === 'brightness') setBrightness(v);
                if (activeParam === 'contrast') setContrast(v);
                if (activeParam === 'saturation') setSaturation(v);
              }}
              minimumTrackTintColor="#00E5FF"
              maximumTrackTintColor="#333"
              thumbTintColor="#FFF"
            />
          </View>
        )}

        {activeTool === 'filters' && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.subPanel}>
            {[
              { id: 'normal', label: 'Original' },
              { id: 'darkDrill', label: 'Sombre / Drill' },
              { id: 'cinema', label: 'Cinéma' },
              { id: 'bw', label: 'Noir & Blanc' },
            ].map((f) => (
              <TouchableOpacity
                key={f.id}
                onPress={() => setSelectedFilter(f.id)}
                style={[styles.filterChip, selectedFilter === f.id && styles.filterChipActive]}
              >
                <Text style={styles.filterText}>{f.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {activeTool === 'text' && (
          <View style={styles.textInputRow}>
            <TextInput
              style={styles.textInput}
              placeholder="Écrire un titre ou texte..."
              placeholderTextColor="#777"
              value={newTextInput}
              onChangeText={setNewTextInput}
            />
            <TouchableOpacity style={styles.addTextBtn} onPress={addTextLayer}>
              <Text style={styles.addTextBtnLabel}>Ajouter</Text>
            </TouchableOpacity>
          </View>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dock}>
          {[
            { id: 'adjust', icon: '🎚️', label: 'Ajuster' },
            { id: 'filters', icon: '🎨', label: 'Filtres' },
            { id: 'text', icon: '🔤', label: 'Texte' },
            { id: 'layers', icon: '📑', label: 'Calques' },
          ].map((tab) => (
            <TouchableOpacity
              key={tab.id}
              style={[styles.dockItem, activeTool === tab.id && styles.dockItemActive]}
              onPress={() => {
                if (tab.id === 'layers') {
                  setShowLayersPanel(!showLayersPanel);
                } else {
                  setActiveTool(tab.id as any);
                }
              }}
            >
              <Text style={styles.dockIcon}>{tab.icon}</Text>
              <Text style={[styles.dockLabel, activeTool === tab.id && styles.dockLabelActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0B0E' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#141419',
  },
  appTitle: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  pillBtn: {
    backgroundColor: '#22222B',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  pillBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  exportBtn: {
    backgroundColor: '#00E5FF',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
  },
  exportText: { color: '#000000', fontWeight: '800', fontSize: 12 },
  canvasWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#070709',
  },
  canvas: { width: SCREEN_WIDTH, height: CANVAS_HEIGHT },
  layersBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(25,25,32,0.9)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#32323E',
  },
  layersBadgeText: { color: '#FFF', fontSize: 12, fontWeight: '600' },
  layersPanel: {
    position: 'absolute',
    top: 50,
    right: 12,
    width: 190,
    backgroundColor: 'rgba(20,20,26,0.96)',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#333',
  },
  panelTitle: { color: '#8C8C9A', fontSize: 10, fontWeight: '700', marginBottom: 6 },
  layerRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  layerEye: { fontSize: 15, marginRight: 8 },
  layerLabel: { color: '#FFF', fontSize: 12, fontWeight: '600' },
  bottomSection: {
    backgroundColor: '#141419',
    paddingTop: 10,
    paddingBottom: 14,
    borderTopWidth: 1,
    borderTopColor: '#23232C',
  },
  subPanel: { paddingHorizontal: 14, marginBottom: 6 },
  paramRow: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 4 },
  paramChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12 },
  paramChipActive: { backgroundColor: '#282834' },
  paramChipText: { color: '#E4E4EE', fontSize: 12, fontWeight: '600' },
  slider: { width: '100%', height: 34 },
  filterChip: {
    backgroundColor: '#202028',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    marginRight: 8,
  },
  filterChipActive: { backgroundColor: '#00E5FF' },
  filterText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  textInputRow: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    gap: 8,
    marginBottom: 8,
  },
  textInput: {
    flex: 1,
    backgroundColor: '#202028',
    color: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  addTextBtn: {
    backgroundColor: '#00E5FF',
    borderRadius: 12,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  addTextBtnLabel: { color: '#000', fontWeight: '700', fontSize: 12 },
  dock: { paddingHorizontal: 10 },
  dockItem: {
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginHorizontal: 4,
    borderRadius: 12,
  },
  dockItemActive: { backgroundColor: '#23232E' },
  dockIcon: { fontSize: 19, marginBottom: 3 },
  dockLabel: { color: '#9898A6', fontSize: 11 },
  dockLabelActive: { color: '#00E5FF', fontWeight: '700' },
});
