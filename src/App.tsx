import { useCallback, useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  CapturedPhoto,
  CapturedVideo,
  FloorLevel,
  FloorMedia,
  FloorPhase,
  FloorPlanData,
  PhotoSlot,
  ProjectConfig,
  WorkspaceTab,
} from './types';
import { generatePhotoSlots } from './lib/slots';
import {
  clearAllStorage,
  createEmptyFloorMedia,
  createFloorLevel,
  DEFAULT_CONFIG,
  deleteAllFloorMediaFromDb,
  deleteFloorPhotoFromDb,
  loadActiveFloorId,
  loadAllFloorMediaFromDb,
  loadSavedConfig,
  loadSavedFloors,
  saveActiveFloorId,
  saveConfig,
  saveFloorPhotoToDb,
  saveFloors,
  saveFloorVideoToDb,
} from './lib/storage';
import { ConfigScreen } from './components/ConfigScreen';
import { WorkspaceHeader } from './components/WorkspaceHeader';
import { MeasureMode } from './components/MeasureMode';
import { VideoMode } from './components/VideoMode';
import { SlotsScreen } from './components/SlotsScreen';
import { FloorCompleteScreen } from './components/FloorCompleteScreen';
import { CameraViewfinder } from './components/CameraViewfinder';
import { ExportScreen } from './components/ExportScreen';

function phaseToTab(phase: FloorPhase): 'medidor' | 'video' | 'fotos' {
  if (phase === 2) return 'video';
  if (phase === 3) return 'fotos';
  return 'medidor';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('config');
  const [config, setConfig] = useState<ProjectConfig>(() => loadSavedConfig());
  const [initialState] = useState<{ floors: FloorLevel[]; activeFloorId: string }>(() => {
    const savedFloors = loadSavedFloors();
    return {
      floors: savedFloors,
      activeFloorId: loadActiveFloorId(savedFloors),
    };
  });
  const [floors, setFloors] = useState<FloorLevel[]>(initialState.floors);
  const [activeFloorId, setActiveFloorId] = useState<string>(initialState.activeFloorId);
  const [mediaByFloor, setMediaByFloor] = useState<Record<string, FloorMedia>>({});
  const [activeCameraTarget, setActiveCameraTarget] = useState<{
    floorId: string;
    slot: PhotoSlot;
  } | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const activeFloor = useMemo(
    () => floors.find((f) => f.id === activeFloorId) || floors[0],
    [floors, activeFloorId],
  );

  const activeMedia: FloorMedia = useMemo(
    () => mediaByFloor[activeFloor.id] || createEmptyFloorMedia(),
    [mediaByFloor, activeFloor.id],
  );

  const activeFloorIndex = useMemo(
    () => floors.findIndex((f) => f.id === activeFloor.id),
    [floors, activeFloor.id],
  );
  const nextFloor =
    activeFloorIndex >= 0 && activeFloorIndex + 1 < floors.length
      ? floors[activeFloorIndex + 1]
      : null;

  const completedFloorsCount = useMemo(
    () => floors.filter((f) => f.status === 'completed').length,
    [floors],
  );

  // Hydrate all per-floor media from IndexedDB v3 on boot
  useEffect(() => {
    let active = true;
    loadAllFloorMediaFromDb().then((stored) => {
      if (!active) return;
      if (Object.keys(stored).length > 0) {
        setMediaByFloor(stored);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist lightweight state to localStorage
  useEffect(() => {
    saveConfig(config);
  }, [config]);

  useEffect(() => {
    saveFloors(floors);
  }, [floors]);

  useEffect(() => {
    saveActiveFloorId(activeFloor.id);
  }, [activeFloor.id]);

  // Slots generated strictly from the active floor's own zones
  const activeFloorSlots = useMemo(
    () =>
      generatePhotoSlots(
        {
          ...config,
          zones: activeFloor.zones,
          ceilingHeightM: activeFloor.ceilingHeightM,
        },
        activeFloor.extraSlots,
      ),
    [config, activeFloor.zones, activeFloor.ceilingHeightM, activeFloor.extraSlots],
  );

  const updateFloor = useCallback(
    (floorId: string, updater: (floor: FloorLevel) => FloorLevel) => {
      setFloors((prev) => prev.map((f) => (f.id === floorId ? updater(f) : f)));
    },
    [],
  );

  const handleUpdateFloorMeta = useCallback(
    (
      floorId: string,
      patch: {
        name?: string;
        anchorNote?: string;
        referenceTileM?: number | null;
        ceilingHeightM?: number;
        status?: 'pending' | 'completed';
        lastPhase?: FloorPhase;
        blueprint?: string;
        blueprintGeneratedAt?: number;
      },
    ) => {
      updateFloor(floorId, (f) => ({ ...f, ...patch }));
    },
    [updateFloor],
  );

  const handleSaveFloorBlueprint = useCallback(
    (floorId: string, blueprint: string, generatedAt: number) => {
      updateFloor(floorId, (f) => ({
        ...f,
        blueprint,
        blueprintGeneratedAt: generatedAt,
      }));
    },
    [updateFloor],
  );

  const handleChangeFloorZones = useCallback(
    (floorId: string, nextZones: string[]) => {
      updateFloor(floorId, (f) => ({ ...f, zones: nextZones }));
    },
    [updateFloor],
  );

  const handleSetPhase = useCallback(
    (phase: FloorPhase) => {
      handleUpdateFloorMeta(activeFloor.id, { lastPhase: phase });
      setActiveTab(phaseToTab(phase));
    },
    [activeFloor.id, handleUpdateFloorMeta],
  );

  const handleSelectFloor = useCallback(
    (floorId: string) => {
      const target = floors.find((f) => f.id === floorId);
      setActiveFloorId(floorId);
      setActiveTab(phaseToTab(target?.lastPhase || 1));
    },
    [floors],
  );

  const handleAddFloor = useCallback(() => {
    const nextNum = floors.length + 1;
    const newFloor = createFloorLevel(nextNum, {
      ceilingHeightM: config.ceilingHeightM,
    });
    setFloors((prev) => [
      ...prev,
      { ...newFloor, floorNumber: prev.length + 1, lastPhase: 1 },
    ]);
    setActiveFloorId(newFloor.id);
    setActiveTab('medidor');
  }, [floors.length, config.ceilingHeightM]);

  const handleRemoveFloor = useCallback(
    (floorId: string) => {
      if (floors.length <= 1) return;
      const remaining = floors
        .filter((f) => f.id !== floorId)
        .map((f, idx) => ({ ...f, floorNumber: idx + 1 }));
      setFloors(remaining);
      if (activeFloorId === floorId) {
        setActiveFloorId(remaining[0].id);
      }
      setMediaByFloor((prev) => {
        if (!prev[floorId]) return prev;
        const next = { ...prev };
        delete next[floorId];
        return next;
      });
      void deleteAllFloorMediaFromDb(floorId);
    },
    [floors, activeFloorId],
  );

  const handleChangeActivePlan = useCallback(
    (nextPlan: FloorPlanData) => {
      updateFloor(activeFloor.id, (f) => ({ ...f, plan: nextPlan }));
    },
    [activeFloor.id, updateFloor],
  );

  const handleSaveWalkthroughVideo = useCallback(
    (next: CapturedVideo | null) => {
      const targetFloorId = activeFloor.id;
      setMediaByFloor((prev) => {
        const curr = prev[targetFloorId] || createEmptyFloorMedia();
        return {
          ...prev,
          [targetFloorId]: { ...curr, walkthroughVideo: next },
        };
      });
      void saveFloorVideoToDb(targetFloorId, 'walkthrough', next);
    },
    [activeFloor.id],
  );

  const handleOpenFloorSlotCamera = useCallback(
    (floorId: string, slot: PhotoSlot) => {
      setActiveCameraTarget({ floorId, slot });
    },
    [],
  );

  const getNextPendingSlotForFloor = useCallback(
    (floorId: string, currentSlotId: string): PhotoSlot | null => {
      const targetFloor = floors.find((f) => f.id === floorId);
      if (!targetFloor) return null;
      const floorSlots = generatePhotoSlots(
        {
          ...config,
          zones: targetFloor.zones,
          ceilingHeightM: targetFloor.ceilingHeightM,
        },
        targetFloor.extraSlots,
      );
      const floorPhotos = mediaByFloor[floorId]?.photos || {};
      const currentIdx = floorSlots.findIndex((s) => s.id === currentSlotId);
      if (currentIdx === -1) return null;
      for (let i = currentIdx + 1; i < floorSlots.length; i += 1) {
        const candidate = floorSlots[i];
        if (!floorPhotos[candidate.id] && !targetFloor.skippedIds.includes(candidate.id)) {
          return candidate;
        }
      }
      return null;
    },
    [floors, config, mediaByFloor],
  );

  const handleSavePhoto = useCallback(
    (photo: CapturedPhoto, goToNext: boolean) => {
      if (!activeCameraTarget) return;
      const targetFloorId = activeCameraTarget.floorId;

      setMediaByFloor((prev) => {
        const curr = prev[targetFloorId] || createEmptyFloorMedia();
        return {
          ...prev,
          [targetFloorId]: {
            ...curr,
            photos: { ...curr.photos, [photo.slotId]: photo },
          },
        };
      });
      updateFloor(targetFloorId, (f) => ({
        ...f,
        skippedIds: f.skippedIds.filter((id) => id !== photo.slotId),
      }));
      void saveFloorPhotoToDb(targetFloorId, photo);

      if (goToNext) {
        const nextSlot = getNextPendingSlotForFloor(targetFloorId, photo.slotId);
        if (nextSlot) {
          setActiveCameraTarget({ floorId: targetFloorId, slot: nextSlot });
        } else {
          setActiveCameraTarget(null);
        }
      } else {
        setActiveCameraTarget(null);
      }
    },
    [activeCameraTarget, updateFloor, getNextPendingSlotForFloor],
  );

  const handleToggleSkip = useCallback(
    (slotId: string) => {
      updateFloor(activeFloor.id, (f) => ({
        ...f,
        skippedIds: f.skippedIds.includes(slotId)
          ? f.skippedIds.filter((id) => id !== slotId)
          : [...f.skippedIds, slotId],
      }));
    },
    [activeFloor.id, updateFloor],
  );

  const handleAddExtraSlot = useCallback(
    (tip: string) => {
      updateFloor(activeFloor.id, (f) => {
        const nextNum = f.extraSlots.length + 1;
        const code = `EXTRA_${String(nextNum).padStart(2, '0')}_DETALLE`;
        const id = `${code}_${Date.now()}`;
        return { ...f, extraSlots: [...f.extraSlots, { id, code, tip }] };
      });
    },
    [activeFloor.id, updateFloor],
  );

  const handleRemoveExtraSlot = useCallback(
    (slotId: string) => {
      const targetFloorId = activeFloor.id;
      updateFloor(targetFloorId, (f) => ({
        ...f,
        extraSlots: f.extraSlots.filter((e) => e.id !== slotId),
        skippedIds: f.skippedIds.filter((id) => id !== slotId),
      }));
      setMediaByFloor((prev) => {
        const curr = prev[targetFloorId];
        if (!curr || !curr.photos[slotId]) return prev;
        const nextPhotos = { ...curr.photos };
        delete nextPhotos[slotId];
        return { ...prev, [targetFloorId]: { ...curr, photos: nextPhotos } };
      });
      void deleteFloorPhotoFromDb(targetFloorId, slotId);
    },
    [activeFloor.id, updateFloor],
  );

  const handleFinishActiveFloorPhase3 = useCallback(() => {
    handleUpdateFloorMeta(activeFloor.id, { status: 'completed', lastPhase: 3 });
    setActiveTab('cierre');
  }, [activeFloor.id, handleUpdateFloorMeta]);

  const handleStartNextFloorFromComplete = useCallback(() => {
    if (nextFloor) {
      handleUpdateFloorMeta(nextFloor.id, { lastPhase: 1 });
      setActiveFloorId(nextFloor.id);
      setActiveTab('medidor');
    } else {
      handleAddFloor();
    }
  }, [nextFloor, handleUpdateFloorMeta, handleAddFloor]);

  const handleResetAll = useCallback(() => {
    const first = createFloorLevel(1);
    setConfig(DEFAULT_CONFIG);
    setFloors([first]);
    setActiveFloorId(first.id);
    setMediaByFloor({});
    setActiveCameraTarget(null);
    setShowResetConfirm(false);
    setActiveTab('config');
    void clearAllStorage();
  }, []);

  const essentialSlots = useMemo(
    () => activeFloorSlots.filter((s) => !s.isExtra),
    [activeFloorSlots],
  );
  const essentialDoneCount = useMemo(
    () => essentialSlots.filter((s) => Boolean(activeMedia.photos[s.id])).length,
    [essentialSlots, activeMedia.photos],
  );

  const nextSlotForActiveCamera = activeCameraTarget
    ? getNextPendingSlotForFloor(
        activeCameraTarget.floorId,
        activeCameraTarget.slot.id,
      )
    : null;

  if (activeTab === 'config') {
    return (
      <ConfigScreen
        config={config}
        onChange={(nextConfig) => {
          setConfig(nextConfig);
          setFloors((prev) => {
            if (prev.length === 1 && prev[0].plan.vertices.length === 0) {
              return [
                {
                  ...prev[0],
                  zones: nextConfig.zones,
                  ceilingHeightM: nextConfig.ceilingHeightM,
                },
              ];
            }
            return prev;
          });
        }}
        onStart={() => setActiveTab(phaseToTab(activeFloor.lastPhase || 1))}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col bg-white text-[#111111]">
      <WorkspaceHeader
        floors={floors}
        activeFloor={activeFloor}
        activeTab={activeTab}
        hasPlan={activeFloor.plan.vertices.length >= 2}
        hasVideo={Boolean(activeMedia.walkthroughVideo)}
        photosDoneCount={essentialDoneCount}
        photosTotalCount={essentialSlots.length}
        completedFloorsCount={completedFloorsCount}
        onSelectFloor={handleSelectFloor}
        onAddFloor={handleAddFloor}
        onSelectPhase={handleSetPhase}
        onOpenSummary={() => setActiveTab('exportar')}
        onBackToConfig={() => setActiveTab('config')}
        rightAction={
          <button
            type="button"
            onClick={() => setShowResetConfirm(true)}
            aria-label="Nueva captura"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        }
      />

      {activeTab === 'medidor' ? (
        <MeasureMode
          key={activeFloor.id}
          config={config}
          floorNumber={activeFloor.floorNumber}
          floorName={activeFloor.name}
          anchorNote={activeFloor.anchorNote}
          referenceTileM={activeFloor.referenceTileM}
          ceilingHeightM={activeFloor.ceilingHeightM}
          zones={activeFloor.zones}
          plan={activeFloor.plan}
          onChangePlan={handleChangeActivePlan}
          onChangeZones={(nextZones) => handleChangeFloorZones(activeFloor.id, nextZones)}
          onUpdateFloorMeta={(patch) => handleUpdateFloorMeta(activeFloor.id, patch)}
          onContinueToVideo={() => handleSetPhase(2)}
        />
      ) : null}

      {activeTab === 'video' ? (
        <VideoMode
          key={activeFloor.id}
          propertyName={config.name}
          floor={activeFloor}
          video={activeMedia.walkthroughVideo}
          onSaveVideo={handleSaveWalkthroughVideo}
          onSaveBlueprint={(blueprint, generatedAt) =>
            handleSaveFloorBlueprint(activeFloor.id, blueprint, generatedAt)
          }
          onBackToMeasure={() => handleSetPhase(1)}
          onContinueToPhotos={() => handleSetPhase(3)}
        />
      ) : null}

      {activeTab === 'fotos' ? (
        <SlotsScreen
          key={activeFloor.id}
          floor={activeFloor}
          slots={activeFloorSlots}
          photos={activeMedia.photos}
          skippedIds={activeFloor.skippedIds}
          onOpenSlotCamera={(slot) => handleOpenFloorSlotCamera(activeFloor.id, slot)}
          onToggleSkip={handleToggleSkip}
          onAddExtraSlot={handleAddExtraSlot}
          onRemoveExtraSlot={handleRemoveExtraSlot}
          onChangeZones={(nextZones) => handleChangeFloorZones(activeFloor.id, nextZones)}
          onUpdateFloorMeta={(patch) => handleUpdateFloorMeta(activeFloor.id, patch)}
          onBackToVideo={() => handleSetPhase(2)}
          onCompleteFloor={handleFinishActiveFloorPhase3}
        />
      ) : null}

      {activeTab === 'cierre' ? (
        <FloorCompleteScreen
          key={activeFloor.id}
          config={config}
          floor={activeFloor}
          media={activeMedia}
          hasNextFloor={Boolean(nextFloor)}
          nextFloorNumber={nextFloor ? nextFloor.floorNumber : null}
          completedFloorsCount={completedFloorsCount}
          onSaveBlueprint={(blueprint, generatedAt) =>
            handleSaveFloorBlueprint(activeFloor.id, blueprint, generatedAt)
          }
          onStartNextFloor={handleStartNextFloorFromComplete}
          onOpenHouseSummary={() => setActiveTab('exportar')}
          onEditFloor={() => handleSetPhase(1)}
        />
      ) : null}

      {activeTab === 'exportar' ? (
        <ExportScreen
          config={config}
          floors={floors}
          mediaByFloor={mediaByFloor}
          onAddFloor={handleAddFloor}
          onRemoveFloor={handleRemoveFloor}
          onChangeFloorZones={handleChangeFloorZones}
          onSaveFloorBlueprint={handleSaveFloorBlueprint}
          onUpdateFloorMeta={handleUpdateFloorMeta}
          onEditFloor={(floorId) => {
            handleUpdateFloorMeta(floorId, { lastPhase: 1 });
            setActiveFloorId(floorId);
            setActiveTab('medidor');
          }}
          onRetakeFloorSlot={handleOpenFloorSlotCamera}
        />
      ) : null}

      {activeCameraTarget ? (
        <CameraViewfinder
          key={`${activeCameraTarget.floorId}::${activeCameraTarget.slot.id}`}
          slot={activeCameraTarget.slot}
          nextSlot={nextSlotForActiveCamera}
          onSavePhoto={handleSavePhoto}
          onClose={() => setActiveCameraTarget(null)}
        />
      ) : null}

      {showResetConfirm ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xl">
            <div className="space-y-1.5">
              <h3
                id="reset-dialog-title"
                className="text-lg font-bold text-[#111111]"
              >
                ¿Iniciar una nueva propiedad?
              </h3>
              <p className="text-sm text-[#525252] leading-relaxed">
                Se borrarán todos los pisos, planos medidos, videos, Blueprints y fotos guardados en este dispositivo.
              </p>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="flex-1 min-h-[46px] rounded-xl border border-[#E5E5E5] text-sm font-semibold text-[#111111] hover:bg-[#F5F5F4] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleResetAll}
                className="flex-1 min-h-[46px] rounded-xl bg-[#FF5A1F] hover:bg-[#E04A14] text-sm font-bold text-white cursor-pointer"
              >
                Borrar todo
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
