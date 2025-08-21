import React, { useMemo, useRef, useState, useEffect } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Stars, Html } from "@react-three/drei";
import * as THREE from "three";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Upload, Download, Search, Map as MapIcon, Info } from "lucide-react";
import Papa from "papaparse";

/**
 * GLOBO 3D INTERATIVO — Jogos por País/Cidade
 * ----------------------------------------------------
 * - Globo 3D (Three.js + React Three Fiber) em AZUL ESCURO.
 * - Controle de câmera: ROTACIONA segurando o botão DIREITO do mouse.
 * - Fundo estilo "digital" com estrelas/partículas.
 * - Marcadores 3D por latitude/longitude (importáveis via CSV/JSON).
 * - Painel lateral com busca e detalhes do país/cidade/jogo.
 *
 * ⚠️ "Todos os jogos do mundo por todas as cidades" não existe como dataset público único.
 *   Então este projeto fornece estrutura completa + importador para você anexar grandes bases.
 */

// Dataset de exemplo — substitua por CSV/JSON externo
const seedData = [
  { country: "Brasil", city: "", game: "Free Fire", genre: "Battle Royale", year: 2017, notes: "Popular mobile", lat: -14.235, lon: -51.9253 },
  { country: "Estados Unidos", city: "", game: "Fortnite", genre: "Battle Royale", year: 2017, notes: "Fenômeno cultural", lat: 39.7837, lon: -100.4459 },
  { country: "Japão", city: "Kyoto", game: "Super Mario Bros.", genre: "Plataforma", year: 1985, notes: "Nintendo", lat: 35.0116, lon: 135.7681 },
  { country: "China", city: "", game: "Honor of Kings", genre: "MOBA (mobile)", year: 2015, notes: "Receita gigante", lat: 35.8617, lon: 104.1954 },
  { country: "Coreia do Sul", city: "Seul", game: "League of Legends", genre: "MOBA", year: 2009, notes: "Esports", lat: 37.5665, lon: 126.9780 },
  { country: "Índia", city: "", game: "BGMI (PUBG Mobile)", genre: "Battle Royale", year: 2021, notes: "Variante local", lat: 22.3511, lon: 78.6677 },
  { country: "Suécia", city: "", game: "Minecraft", genre: "Sandbox", year: 2011, notes: "Mojang", lat: 60.1282, lon: 18.6435 },
];

// ---------- Utilidades ----------
function toRad(deg) { return (deg * Math.PI) / 180; }
function latLonToVec3(lat, lon, radius = 1) {
  // conversão geodésica -> coordenada 3D do globo (Y = eixo polar)
  const phi = toRad(90 - lat);
  const theta = toRad(lon + 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

function normalizeRows(rows) {
  return rows
    .map(r => ({
      country: (r.country || r.país || r.pais || r.Country || "").toString().trim(),
      city: (r.city || r.cidade || r.City || "").toString().trim(),
      game: (r.game || r.jogo || r.Game || "").toString().trim(),
      genre: (r.genre || r.gênero || r.genero || r.Genre || "").toString().trim(),
      year: Number(r.year || r.ano || r.Year) || "",
      notes: (r.notes || r.nota || r.Notes || "").toString().trim(),
      lat: Number(r.lat),
      lon: Number(r.lon),
    }))
    .filter(r => r.country && r.game && Number.isFinite(r.lat) && Number.isFinite(r.lon));
}

// ---------- Componentes 3D ----------
function Atmosphere() {
  // Esfera maior e semi-transparente para glow azul
  return (
    <mesh scale={1.06}>
      <sphereGeometry args={[1, 64, 64]} />
      <meshPhongMaterial
        emissive={new THREE.Color("#0a2a66")}
        emissiveIntensity={0.45}
        color={new THREE.Color("#0b1f4d")}
        transparent
        opacity={0.2}
        side={THREE.BackSide}
      />
    </mesh>
  );
}

function Globe({ onMarkerClick, markers }) {
  const group = useRef();
  const { gl } = useThree();

  // Material azul escuro com leve brilho
  const material = useMemo(() => new THREE.MeshPhongMaterial({
    color: new THREE.Color("#0a1b3f"),
    emissive: new THREE.Color("#0b2f73"),
    emissiveIntensity: 0.15,
    shininess: 20,
    specular: new THREE.Color("#1d3d7a"),
  }), []);

  // luzes
  const lightRef = useRef();
  useFrame(({ clock }) => {
    // movimento sutil da luz para dar vida
    const t = clock.getElapsedTime();
    if (lightRef.current) {
      lightRef.current.position.set(Math.sin(t * 0.3) * 5, 2.5, Math.cos(t * 0.3) * 5);
    }
  });

  // Raycaster para clique nos marcadores
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const mouse = useMemo(() => new THREE.Vector2(), []);

  useEffect(() => {
    const el = gl.domElement;
    const onClick = (e) => {
      // pega posição do mouse
      const rect = el.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, gl.__r3f.root.getState().camera);
      const intersects = raycaster.intersectObjects(group.current.children, true);
      const hit = intersects.find(i => i.object.userData && i.object.userData.__marker);
      if (hit && onMarkerClick) onMarkerClick(hit.object.userData.__marker);
    };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, [gl, mouse, raycaster, onMarkerClick]);

  return (
    <group ref={group}>
      {/* esfera do globo */}
      <mesh>
        <sphereGeometry args={[1, 128, 128]} />
        <primitive object={material} attach="material" />
      </mesh>
      <Atmosphere />

      {/* marcadores */}
      {markers.map((m, idx) => (
        <group key={idx} position={latLonToVec3(m.lat, m.lon, 1.002)}>
          <mesh userData={{ __marker: m }}>
            <sphereGeometry args={[0.0075, 16, 16]} />
            <meshStandardMaterial emissiveIntensity={1} emissive={new THREE.Color("#4ea1ff")} color={new THREE.Color("#7fb7ff")} />
          </mesh>
        </group>
      ))}

      {/* luzes */}
      <pointLight ref={lightRef} intensity={1.2} color={"#6aa8ff"} />
      <ambientLight intensity={0.25} />
    </group>
  );
}

function DigitalBackdrop() {
  // Estrelas + grade suave para vibe high-tech
  return (
    <group>
      <Stars radius={100} depth={50} count={4000} factor={2.5} saturation={0} fade />
      {/* Halo azul escuro */}
      <mesh scale={[80, 80, 80]}>
        <sphereGeometry args={[1, 32, 32]} />
        <meshBasicMaterial color={"#07142f"} side={THREE.BackSide} />
      </mesh>
    </group>
  );
}

function RigControls() {
  // OrbitControls: ROTATE no botão DIREITO, pan desativado
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(0, 0, 2.6);
  }, [camera]);
  return (
    <OrbitControls
      enableZoom
      enablePan={false}
      enableRotate
      mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }}
      // Nota: pan não funciona pois enablePan=false; mantemos mapeamento por compatibilidade
      rotateSpeed={0.75}
      zoomSpeed={0.7}
    />
  );
}

// ---------- UI/APP ----------
export default function WorldGameGlobe() {
  const [data, setData] = useState(seedData);
  const [query, setQuery] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const fileRef = useRef(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data;
    return data.filter(d => [d.country, d.city, d.game, d.genre, String(d.year)].some(v => (v||"").toLowerCase().includes(q)));
  }, [data, query]);

  function handleUpload(e){
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext === "json") {
      const reader = new FileReader();
      reader.onload = () => {
        try { const json = JSON.parse(String(reader.result)); if (Array.isArray(json)) setData(normalizeRows(json)); }
        catch { alert("JSON inválido"); }
      };
      reader.readAsText(file);
    } else {
      Papa.parse(file, { header: true, complete: (results) => setData(normalizeRows(results.data || [])), error: () => alert("Falha ao ler CSV") });
    }
  }

  const markers = useMemo(() => filtered.map((d, i) => ({ ...d, id: i })), [filtered]);

  const onMarkerClick = (m) => { setSelected(m); setSheetOpen(true); };

  // Download do CSV modelo
  function downloadTemplate(){
    const cols = ["country","city","game","genre","year","notes","lat","lon"]; 
    const rows = [cols.join(",")].concat(
      seedData.map(r => cols.map(c => (r[c] ?? "")).join(","))
    ).join("
");
    const blob = new Blob([rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "jogos_por_pais_template.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen w-full bg-[#050c1e] text-white">
      <header className="sticky top-0 z-10 bg-[#050c1e]/70 backdrop-blur border-b border-white/10">
        <div className="max-w-6xl mx-auto flex items-center gap-3 p-4">
          <MapIcon className="w-6 h-6" />
          <h1 className="text-lg sm:text-xl font-semibold">Globo 3D — Jogos Mais Famosos por País/Cidade</h1>
          <div className="ml-auto flex items-center gap-2">
            <div className="relative w-72 max-w-[60vw]">
              <Search className="absolute left-3 top-2.5 w-4 h-4 opacity-70" />
              <Input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar jogo, país, cidade..." className="pl-9 bg-white/5 border-white/10 text-white placeholder:text-white/50" />
            </div>
            <Button onClick={downloadTemplate} className="gap-2" variant="secondary">
              <Download className="w-4 h-4"/> Baixar CSV modelo
            </Button>
            <Button variant="outline" className="gap-2 border-white/20 text-white" onClick={()=>fileRef.current?.click()}>
              <Upload className="w-4 h-4"/> Importar CSV/JSON
            </Button>
            <input ref={fileRef} type="file" accept=".csv,.json" className="hidden" onChange={handleUpload} />
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-9 overflow-hidden bg-[#081432] border-white/10 shadow-xl">
          <CardContent className="p-0">
            <div className="w-full h-[70vh]">
              <Canvas camera={{ position: [0,0,2.6], fov: 50 }}>
                <DigitalBackdrop />
                <Globe markers={markers} onMarkerClick={onMarkerClick} />
                <RigControls />
                {/* dica de interação */}
                <Html position={[0,-1.6,0]} center style={{ pointerEvents: "none" }}>
                  <div className="text-xs text-white/60">clique nos pontos • rotacione com o <b>botão direito</b></div>
                </Html>
              </Canvas>
            </div>
          </CardContent>
        </Card>

        <aside className="lg:col-span-3 space-y-4">
          <Card className="bg-[#0b1840] border-white/10">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4" />
                <h2 className="font-semibold">Como usar</h2>
              </div>
              <ol className="list-decimal list-inside text-sm text-white/80 space-y-1">
                <li>Segure o <b>botão direito</b> e arraste para girar o globo.</li>
                <li>Use a busca para filtrar por jogo/país/cidade.</li>
                <li>Importe um arquivo CSV/JSON com colunas: <code>country, city, game, genre, year, notes, lat, lon</code>.</li>
                <li>Clique nos pontos luminosos para ver detalhes.</li>
              </ol>

              <Tabs defaultValue="sobre" className="mt-2">
                <TabsList className="grid grid-cols-2 bg-white/10">
                  <TabsTrigger value="sobre">Resumo</TabsTrigger>
                  <TabsTrigger value="dados">Notas</TabsTrigger>
                </TabsList>
                <TabsContent value="sobre" className="text-sm text-white/80">
                  Globo 3D em azul escuro, com fundo digital. Dados iniciais são exemplos; substitua por seu dataset.
                </TabsContent>
                <TabsContent value="dados" className="text-sm text-white/80">
                  "Jogo mais famoso" é subjetivo. Para catálogos grandes, divida arquivos por região e importe progressivamente.
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </aside>
      </main>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md bg-[#0b1840] text-white">
          <SheetHeader>
            <SheetTitle>Detalhes</SheetTitle>
            <SheetDescription className="text-white/70">
              {selected ? `${selected.city ? selected.city+", " : ""}${selected.country}` : "Selecione um marcador"}
            </SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-3">
            {selected && (
              <Card className="bg-[#0c1e4f] border-white/10">
                <CardContent className="p-3 text-sm">
                  <div className="font-medium text-white">{selected.game}</div>
                  <div className="text-white/80">
                    {selected.genre && <span>Gênero: {selected.genre}. </span>}
                    {selected.year && <span>Ano: {selected.year}. </span>}
                    {selected.notes && <span>Notas: {selected.notes}</span>}
                  </div>
                  <div className="text-white/60 mt-2">Lat/Lon: {selected.lat}, {selected.lon}</div>
                </CardContent>
              </Card>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <footer className="max-w-7xl mx-auto p-6 text-center text-xs text-white/50">
        Base pronta para grandes datasets. Se quiser, eu adapto para consumir sua própria API/planilha.
      </footer>
    </div>
  );
}
