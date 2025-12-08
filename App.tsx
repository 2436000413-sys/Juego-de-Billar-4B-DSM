
// Componentes de React/React Native.
import React, { useEffect, useRef, useState } from 'react';
import { useWindowDimensions, PanResponder, SafeAreaView, StatusBar, StyleSheet, Text, View, Platform, Image, ImageBackground, Animated, TouchableOpacity, Modal, Dimensions, ScrollView } from 'react-native';
import Orientation from 'react-native-orientation-locker'; // Controla la orientación.
import Sound from 'react-native-sound'; // Reproduce sonidos.

// Constantes
const TABLE_IMAGE = require('./assets/spr_background4.png');

// Estructura de una bola.
type Ball = { id: number; x: number; y: number; vx: number; vy: number; number: number; color: string; potted: boolean };

// Colores de las bolas.
const BALL_COLORS = ['#ffffff', '#f4d35e', '#ee6c4d', '#3a86ff', '#ff9f1c', '#8e44ad', '#2a9d8f', '#e63946', '#000000', '#f4d35e', '#ee6c4d', '#3a86ff', '#ff9f1c', '#8e44ad', '#2a9d8f', '#e63946'];

/** Posiciona las bolas al inicio. */
function makeBalls(TABLE_WIDTH: number, TABLE_HEIGHT: number, BALL_RADIUS: number): Ball[] {
  const balls: Ball[] = [];
  balls.push({ id: 0, x: TABLE_WIDTH * 0.25, y: TABLE_HEIGHT * 0.5, vx: 0, vy: 0, number: 0, color: BALL_COLORS[0], potted: false });
  const startX = TABLE_WIDTH * 0.75;
  const startY = TABLE_HEIGHT * 0.5;
  let n = 1;
  // Triángulo inicial de bolas.
  for (let row = 4; row >= 0; row--) {
    const cols = 5 - row;
    for (let c = 0; c < cols; c++) {
      if (n > 15) break;
      const x = startX - row * BALL_RADIUS * 1.732;
      const y = startY + (c - (cols - 1) / 2) * BALL_RADIUS * 2;
      balls.push({ id: n, x, y, vx: 0, vy: 0, number: n, color: BALL_COLORS[n], potted: false });
      n++;
    }
  }
  return balls;
}

/** Coordenadas de las buchacas. */
function pocketPositions(TABLE_WIDTH: number, TABLE_HEIGHT: number, BALL_RADIUS: number) {
  return [
    { x: BALL_RADIUS * 1.5, y: BALL_RADIUS * 1.5 },
    { x: TABLE_WIDTH * 0.5, y: BALL_RADIUS * 2 },
    { x: TABLE_WIDTH - BALL_RADIUS * 1.5, y: BALL_RADIUS * 1.5 },
    { x: BALL_RADIUS * 1.5, y: TABLE_HEIGHT - BALL_RADIUS * 1.5 },
    { x: TABLE_WIDTH * 0.5, y: TABLE_HEIGHT - BALL_RADIUS * 2 },
    { x: TABLE_WIDTH - BALL_RADIUS * 1.5, y: TABLE_HEIGHT - BALL_RADIUS * 1.5 },
  ];
}

// Modos de juego.
type GameMode = 'vs-cpu' | '2-player';

/** Pantalla de juego: lógica, física y renderizado. */
function GameScreen({ onBack, gameMode, isMuted, onToggleMute }: { onBack: () => void; gameMode: GameMode; isMuted: boolean; onToggleMute: () => void; }): React.ReactElement {
  const { width, height } = useWindowDimensions();

  // Dimensiones de la mesa según el ancho de pantalla.
  const TABLE_WIDTH = width;
  const TABLE_ASPECT_RATIO = 1280 / 640; 
  const actualTableHeight = TABLE_WIDTH / TABLE_ASPECT_RATIO;
  const TABLE_HEIGHT = actualTableHeight;
  const BALL_RADIUS = Math.max(8, Math.round(TABLE_WIDTH * 0.015));
  const POCKET_RADIUS = Math.round(BALL_RADIUS * 3);

  // --- Estados del juego ---
  const [currentPlayer, setCurrentPlayer] = useState<'player1' | 'player2' | 'cpu'>('player1'); // Turno actual.
  const [ballsAreMoving, setBallsAreMoving] = useState(false); // Bolas en movimiento.
  const [playerBallType, setPlayerBallType] = useState<'solid' | 'stripe' | null>(null); // Tipo de bola del jugador 1.
  const [playerPottedBalls, setPlayerPottedBalls] = useState<Ball[]>([]); // Bolas metidas por jugador 1.
  const [cpuPottedBalls, setCpuPottedBalls] = useState<Ball[]>([]); // Bolas metidas por jugador 2/CPU.
  const [playerScore, setPlayerScore] = useState(0); // Puntuación jugador 1.
  const [cpuScore, setCpuScore] = useState(0);     // Puntuación jugador 2/CPU.
  const [gameOver, setGameOver] = useState<string | null>(null); // Mensaje de fin de juego.

  // Estado inicial de las bolas.
  const [balls, setBalls] = useState<Ball[]>(() => makeBalls(TABLE_WIDTH, TABLE_HEIGHT, BALL_RADIUS));
  // Mapa de opacidad para animaciones.
  const opacityMap = useRef(new Map<number, Animated.Value>());

  // Sincroniza opacidad con las bolas.
  useEffect(() => {
    balls.forEach(b => {
      if (!opacityMap.current.has(b.id)) {
        opacityMap.current.set(b.id, new Animated.Value(b.potted ? 0 : 1));
      }
    });
  }, [balls]);

  //  bucle de juego 
  const raf = useRef<number | null>(null); // ID del bucle de animación.
  const lastT = useRef<number | null>(null); // Tiempo del último fotograma (para dt).
  const ballRef = useRef(balls); // Ref para acceder a las bolas en el bucle de física.
  useEffect(() => { ballRef.current = balls; }, [balls]);

  // Refs para acceder al estado actual en la lógica del juego sin problemas de "estado obsoleto".
  const ballsAreMovingRef = useRef(ballsAreMoving);
  const currentPlayerRef = useRef(currentPlayer);
  const playerBallTypeRef = useRef(playerBallType);
  const playerPottedBallsRef = useRef(playerPottedBalls);
  const cpuPottedBallsRef = useRef(cpuPottedBalls);
  const playerScoreRef = useRef(playerScore);
  const cpuScoreRef = useRef(cpuScore);
  const pottedInLastTurnRef = useRef<Ball[]>([]); // Bolas metidas en el turno actual.
  useEffect(() => { ballsAreMovingRef.current = ballsAreMoving; }, [ballsAreMoving]);

  // Re-escala las bolas si cambia el tamaño de la pantalla.
  const prevDimensions = useRef({ width: TABLE_WIDTH, height: TABLE_HEIGHT });
  useEffect(() => {
    const oldWidth = prevDimensions.current.width;
    const oldHeight = prevDimensions.current.height;

    // Si las dimensiones cambian, escala las posiciones.
    if (oldWidth !== TABLE_WIDTH || oldHeight !== TABLE_HEIGHT) {
      const scaleX = TABLE_WIDTH / oldWidth;
      const scaleY = TABLE_HEIGHT / oldHeight;

      setBalls(currentBalls => currentBalls.map(b => ({ ...b, x: b.x * scaleX, y: b.y * scaleY })));

      // Actualiza las dimensiones de referencia.
      prevDimensions.current = { width: TABLE_WIDTH, height: TABLE_HEIGHT };
    }
  }, [TABLE_WIDTH, TABLE_HEIGHT]);
  useEffect(() => { currentPlayerRef.current = currentPlayer; }, [currentPlayer]);
  useEffect(() => { playerBallTypeRef.current = playerBallType; }, [playerBallType]);
  useEffect(() => { playerScoreRef.current = playerScore; }, [playerScore]); // Sincronizar refs
  useEffect(() => { cpuScoreRef.current = cpuScore; }, [cpuScore]);       // Sincronizar refs

  const FRICTION = 0.992;
  const BALL_RESTITUTION = 0.98; // Elasticidad entre bolas.
  const WALL_RESTITUTION = 0.9; // Elasticidad con paredes.

  // --- Animaciones del taco y línea de apuntado 
  const stickPos = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current; // Posición del taco.
  const stickRotation = useRef(new Animated.Value(0)).current; // Rotación del taco.
  const stickPullback = useRef(new Animated.Value(0)).current; // Retroceso del taco.
  const shotParams = useRef({ angle: 0, power: 0 }); // Parámetros del tiro.
  
  const aimLinePos = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current; // Posición de la línea de mira.
  const aimLineRotation = useRef(new Animated.Value(0)).current; // Rotación de la línea de mira.
  const aimLineOpacity = useRef(new Animated.Value(0)).current; // Opacidad de la línea de mira.

  // Lógica de la CPU 
  // Se ejecuta cuando es el turno de la CPU.
  const handleCpuTurn = () => {
    setTimeout(() => {
      const cpuBallType = playerBallTypeRef.current === 'solid' ? 'stripe' : 'solid';
      const targetBalls = balls.filter(b => {
        if (b.potted || b.id === 0) return false;
        if (playerBallTypeRef.current === null) return true; // En el saque, puede golpear cualquiera
        if (cpuBallType === 'solid') return b.number < 8;
        if (cpuBallType === 'stripe') return b.number > 8;
        return false;
      });

      if (targetBalls.length === 0) {
        // Si no hay bolas objetivo, apunta a la 8.
        const ball8 = balls.find(b => b.id === 8 && !b.potted);
        if (ball8) targetBalls.push(ball8);
      }

      if (targetBalls.length > 0) {
        const cue = balls[0];
        const pockets = pocketPositions(TABLE_WIDTH, TABLE_HEIGHT, BALL_RADIUS);
        let bestShot = null;

        // Evalúa el mejor tiro.
        for (const targetBall of targetBalls) {
          for (const pocket of pockets) {
            const distToPocket = Math.hypot(targetBall.x - pocket.x, targetBall.y - pocket.y);
            if (bestShot === null || distToPocket < bestShot.distToPocket) {
              bestShot = { targetBall, pocket, distToPocket };
            }
          }
        }

        if (bestShot) {
          // Calcula la posición de la "bola fantasma".
          const target = bestShot.targetBall;
          const pocket = bestShot.pocket;

          const vecTx = pocket.x - target.x;
          const vecTy = pocket.y - target.y;
          const mag = Math.hypot(vecTx, vecTy);
          const unitVecTx = vecTx / mag;
          const unitVecTy = vecTy / mag;

          // Posición objetivo para la bola blanca.
          const ghostBallX = target.x - unitVecTx * (BALL_RADIUS * 2);
          const ghostBallY = target.y - unitVecTy * (BALL_RADIUS * 2);

          // La CPU apunta a la bola fantasma con fuerza constante.
          const dx = ghostBallX - cue.x;
          const dy = ghostBallY - cue.y;
          const dist = Math.hypot(dx, dy);
          const speed = 10; // Fuerza de tiro constante para la CPU.

          const newBalls = [...balls];
          if (dist > 0) { // Evitar división por cero
            newBalls[0].vx = (dx / dist) * speed;
            newBalls[0].vy = (dy / dist) * speed;
          }
          setBalls(newBalls);
          setBallsAreMoving(true);
        } else {
          // Si la CPU no encuentra un tiro, cede el turno.
          console.log("CPU no encontró un tiro válido, cediendo turno.");
          const nextPlayer = 'player1';
          setCurrentPlayer(nextPlayer);
        }
      }
    }, 500); // Espera antes de jugar.
  };

  // --- Bucle de juego (motor de física) ---
  // Se ejecuta en cada fotograma para actualizar la física del juego.
  useEffect(() => {
    const loop = () => {
      const now = Date.now();
      if (!lastT.current) lastT.current = now;
      const dt = Math.min(32, now - (lastT.current ?? now)) / 1000;
      lastT.current = now;

      const currentBalls = ballRef.current;
      let anyBallIsMoving = false;

      for (const b of currentBalls) {
        // Aplica fricción y actualiza posición.
        if (b.potted) continue;
        b.x += b.vx * dt * 60;
        b.y += b.vy * dt * 60;
        b.vx *= FRICTION;
        b.vy *= FRICTION;
        if (Math.hypot(b.vx, b.vy) < 0.01) { b.vx = 0; b.vy = 0; }
        if (b.vx !== 0 || b.vy !== 0) anyBallIsMoving = true;
      }

      // Detección de bolas en buchacas (pockets).
      const pockets = pocketPositions(TABLE_WIDTH, TABLE_HEIGHT, BALL_RADIUS);
      const newlyPotted: Ball[] = [];
      for (const b of currentBalls) {
        if (b.potted) continue;
        for (const p of pockets) {
          const d = Math.hypot(b.x - p.x, b.y - p.y);
          if (d < POCKET_RADIUS) {
            if (b.id === 0) {
              // Reposiciona la bola blanca si es metida.
              b.x = TABLE_WIDTH * 0.25;
              b.y = TABLE_HEIGHT * 0.5;
              b.vx = 0;
              b.vy = 0;
              const opacity = opacityMap.current.get(b.id);
              if (opacity) { opacity.setValue(1); }
              newlyPotted.push(b); // Se añade para gestionar la falta.
            } else {
              // Marca la bola como metida.
              b.potted = true; 
              b.vx = 0; b.vy = 0;
              newlyPotted.push(b);
              const opacity = opacityMap.current.get(b.id);
              if (opacity) { Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }).start(); }
            }
            break; 
          }
        }
      }
      // Guarda las bolas metidas para procesarlas al final del turno.
      if (newlyPotted.length > 0) {
        pottedInLastTurnRef.current.push(...newlyPotted);
      }

      // Área de juego para colisiones con paredes.
      const TABLE_MARGIN = BALL_RADIUS * 2.5;
      const playAreaLeft = TABLE_MARGIN;
      const playAreaRight = TABLE_WIDTH - TABLE_MARGIN;
      const playAreaTop = TABLE_MARGIN;
      const playAreaBottom = TABLE_HEIGHT - TABLE_MARGIN;
      
      for (const b of currentBalls) {
          if (b.potted) continue;

          // Evita rebotes cerca de una buchaca.
          const isNearPocket = pockets.some(p => Math.hypot(b.x - p.x, b.y - p.y) < POCKET_RADIUS);
          
          if (!isNearPocket) { // Rebote con las paredes.
            if (b.x - BALL_RADIUS < playAreaLeft) { b.x = playAreaLeft + BALL_RADIUS; b.vx = -b.vx * WALL_RESTITUTION; }
            if (b.x + BALL_RADIUS > playAreaRight) { b.x = playAreaRight - BALL_RADIUS; b.vx = -b.vx * WALL_RESTITUTION; }
            if (b.y - BALL_RADIUS < playAreaTop) { b.y = playAreaTop + BALL_RADIUS; b.vy = -b.vy * WALL_RESTITUTION; }
            if (b.y + BALL_RADIUS > playAreaBottom) { b.y = playAreaBottom - BALL_RADIUS; b.vy = -b.vy * WALL_RESTITUTION; }
          }
      }

      // Detección y resolución de colisiones entre bolas.
      for (let i = 0; i < balls.length; i++) {
        for (let j = i + 1; j < currentBalls.length; j++) {
          const A = currentBalls[i], B = currentBalls[j]; if (A.potted || B.potted) continue;
          const dx = B.x - A.x, dy = B.y - A.y, dist = Math.hypot(dx, dy), minD = BALL_RADIUS * 2;
          if (dist > 0 && dist < minD) {
            const nx = dx / dist, ny = dy / dist, overlap = (minD - dist) / 2;
            A.x -= nx * overlap; A.y -= ny * overlap; B.x += nx * overlap; B.y += ny * overlap;
            const rvx = B.vx - A.vx, rvy = B.vy - A.vy, rel = rvx * nx + rvy * ny; 
            if (rel < 0) { const jImp = (-(1 + BALL_RESTITUTION) * rel) / 2; const ix = jImp * nx, iy = jImp * ny; A.vx -= ix; A.vy -= iy; B.vx += ix; B.vy += iy; }
          }
        }
      }

      // Activa la lógica de fin de turno si las bolas se detienen.
      if (ballsAreMovingRef.current && !anyBallIsMoving) {
        setBallsAreMoving(false);
      }

      setBalls([...currentBalls]); // Actualiza el estado para renderizar.
      if (raf.current !== null) raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [TABLE_WIDTH, TABLE_HEIGHT, gameMode]);

  // --- Lógica de fin de turno ---
  // Se ejecuta cuando las bolas dejan de moverse para gestionar el fin de turno.
  useEffect(() => {
    if (ballsAreMoving) return;
 
    const pottedInThisTurn = pottedInLastTurnRef.current;
    const wasShotTaken = balls.some(b => b.vx !== 0 || b.vy !== 0);
 
    // Evita ejecutar al inicio, a menos que se haya realizado un tiro.
    if (pottedInThisTurn.length === 0 && !wasShotTaken && lastT.current === null) {
      return;
    }
    pottedInLastTurnRef.current = []; // Limpia para el siguiente turno.

    // 1. Asigna tipo de bola (lisas/rayadas) si la mesa está abierta.
    let playerBallTypeAfterThisPot = playerBallType;
    if (playerBallType === null) {
      const firstNon8BallPotted = pottedInThisTurn.find(b => b.id !== 8 && b.id !== 0);
      if (firstNon8BallPotted) {
        const ballType = firstNon8BallPotted.number < 8 ? 'solid' : 'stripe';
        const newPlayerBallType = (currentPlayer === 'player1') ? ballType : (ballType === 'solid' ? 'stripe' : 'solid');
        setPlayerBallType(newPlayerBallType);
        playerBallTypeAfterThisPot = newPlayerBallType;
      }
    }

    // 2. Actualiza puntuaciones y listas de bolas metidas.
    pottedInThisTurn.forEach(b => {
      if (b.id === 8 || b.id === 0) return;
      const ballType = b.number < 8 ? 'solid' : 'stripe';
      const isPlayer1Ball = ballType === playerBallTypeAfterThisPot;
      if ((playerBallTypeAfterThisPot === 'solid' && isPlayer1Ball) || (playerBallTypeAfterThisPot === 'stripe' && isPlayer1Ball)) {
        setPlayerScore(prev => prev + 1);
        setPlayerPottedBalls(prev => [...prev, b]);
      } else {
        setCpuScore(prev => prev + 1);
        setCpuPottedBalls(prev => [...prev, b]);
      }
    });

    // 3. Lógica de fin de juego (al meter la bola 8).
    const potted8Ball = pottedInThisTurn.find(b => b.id === 8);
    if (potted8Ball) {
      const currentPlayerIsPlayer1 = currentPlayer === 'player1';
      const currentPlayersScore = currentPlayerIsPlayer1 ? playerScoreRef.current : cpuScoreRef.current;
      const opponentName = getPlayerName(currentPlayer === 'player1' ? (gameMode === 'vs-cpu' ? 'cpu' : 'player2') : 'player1');

      if (currentPlayersScore === 7) { // Victoria legal.
        setGameOver(currentPlayerIsPlayer1 ? '¡Felicidades, ganaste!' : `Gana ${opponentName}`);
      } else { // Derrota por meter la 8 antes.
        setGameOver(`¡Falta! Metiste la bola 8 antes de tiempo. Gana ${opponentName}.`);
      }
      return; // Fin del juego
    }

    // 4. Determina si el turno debe cambiar.
    const whiteBallPotted = pottedInThisTurn.some(b => b.id === 0);

    const pottedAnyNumberedBall = pottedInThisTurn.some(b => b.id !== 0);

    const pottedAtLeastOneOwnBall = pottedInThisTurn.some(b => {
      if (b.id === 0 || b.id === 8) return false;
      if (playerBallTypeAfterThisPot === null) return true; // Mesa abierta, cualquier bola vale.
      const ballType = b.number < 8 ? 'solid' : 'stripe';
      const isPlayer1Ball = ballType === playerBallTypeAfterThisPot;
      return (currentPlayer === 'player1' && isPlayer1Ball) || ((currentPlayer === 'cpu' || currentPlayer === 'player2') && !isPlayer1Ball);
    });
    
    // El turno cambia por falta, no meter bola, o meter bola del oponente.
    const shouldTurnOver = 
      whiteBallPotted ||
      !pottedAnyNumberedBall ||
      (pottedAnyNumberedBall && !pottedAtLeastOneOwnBall);
    
    // Cambia de jugador o, si es CPU, inicia su turno.
    if (shouldTurnOver) {
      const nextPlayer = gameMode === 'vs-cpu' ? (currentPlayer === 'player1' ? 'cpu' : 'player1') : (currentPlayer === 'player1' ? 'player2' : 'player1');
      setCurrentPlayer(nextPlayer);
      if (nextPlayer === 'cpu') handleCpuTurn();
    } else {
      // Si la CPU mete bola, vuelve a tirar.
      if (currentPlayer === 'cpu') {
        handleCpuTurn();
      }
    }

  }, [ballsAreMoving]);

  // Gestos (PanResponder) para el tiro
  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => (currentPlayer === 'player1' || currentPlayer === 'player2') && !ballsAreMoving, // Permite el tiro si es turno de un jugador y las bolas están quietas.
    onPanResponderGrant: (e) => { 
      stickPullback.setValue(0);
      aimLineOpacity.setValue(0); // Oculta la línea al empezar a tocar
    },
    onPanResponderMove: (e, gestureState) => {
      const touch = e.nativeEvent;
      const tx = touch.locationX;
      const ty = touch.locationY;
      const cue = ballRef.current[0];

      // El taco pivota sobre la bola blanca.
      stickPos.setValue({ x: cue.x, y: cue.y });

      // Calcula ángulo y potencia del tiro.
      const dx = tx - cue.x;
      const dy = ty - cue.y;
      const angle = Math.atan2(dy, dx) * (180 / Math.PI);
      const dist = Math.hypot(dx, dy);
      
      // Guarda parámetros y actualiza rotación del taco.
      shotParams.current = { angle: angle, power: dist };
      stickRotation.setValue(angle);
      stickPullback.setValue(-dist); // Retroceso visual del taco.

      // Actualiza la línea de apuntado.
      aimLinePos.setValue({ x: cue.x, y: cue.y });
      aimLineRotation.setValue(angle);
      aimLineOpacity.setValue(dist > BALL_RADIUS ? 1 : 0);
    },
    onPanResponderRelease: (e) => { 
      const cue = ballRef.current[0];
      if (!cue) return; 

      aimLineOpacity.setValue(0); // Oculta la línea.
      
      const { angle, power } = shotParams.current;
      const speed = Math.min(power / 20, 12);

      stickPullback.setValue(0); // Reinicia el taco.
      if (power > BALL_RADIUS) {
        const angleRad = angle * (Math.PI / 180);
        const nx = Math.cos(angleRad);
        const ny = Math.sin(angleRad); // Aplica la velocidad a la bola blanca.
        const newBalls = [...ballRef.current]; // CORRECCIÓN: Usar la referencia actualizada
        newBalls[0].vx = nx * speed;
        newBalls[0].vy = ny * speed; // Aplica la velocidad a la bola blanca.
        setBalls(newBalls);
        setBallsAreMoving(true);
      } 
    },
  });

  function resetTable() {
    // Reinicia el juego.
    const newBalls = makeBalls(TABLE_WIDTH, TABLE_HEIGHT, BALL_RADIUS);    
    opacityMap.current.clear();
    newBalls.forEach(b => {
      opacityMap.current.set(b.id, new Animated.Value(1));
    });
    setBalls(newBalls);
  }

  // Nombre del jugador actual.
  const getPlayerName = (player: 'player1' | 'player2' | 'cpu') => {
    if (gameMode === 'vs-cpu') {
      return player === 'player1' ? 'Jugador' : 'CPU';
    }
    return player === 'player1' ? 'Jugador 1' : 'Jugador 2';
  };

  // --- Variables para renderizar ---
  const player1Name = getPlayerName('player1');
  const player2Name = getPlayerName(gameMode === 'vs-cpu' ? 'cpu' : 'player2');

  const player1BallType = playerBallType;
  const player2BallType = playerBallType === 'solid' ? 'stripe' : 'solid';

  const player1Potted = playerPottedBalls;
  const player2Potted = cpuPottedBalls;
  const player1Score = playerScore;
  const player2Score = cpuScore;

  const ballsRemaining = balls.filter((b) => !b.potted && b.number !== 0).length;

  // --- Renderizado de GameScreen ---
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle={Platform.OS === 'ios' ? 'dark-content' : 'light-content'} />
      <Text style={styles.turnIndicator}>Turno: {getPlayerName(currentPlayer)}</Text>
      {/* Modal de fin de juego */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={!!gameOver}
        onRequestClose={() => {}}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Fin del Juego</Text>
            <Text style={styles.winnerText}>{gameOver}</Text>
            <TouchableOpacity 
              style={styles.modalButton} 
              onPress={() => {
                resetTable(); // Reset game state
                onBack(); // Regresa al  menu
              }}
            >
              <Text style={styles.buttonText}>Volver al Menú</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      {/* Marcador de puntuación */}
      <View style={styles.scoreboardContainer}>
          <View style={styles.playerScoreboard}>
              <Text style={styles.scoreboardLabel}>{player1Name} ({player1BallType === 'solid' ? 'Lisas' : player1BallType === 'stripe' ? 'Rayadas' : 'N/A'}): {player1Score}/7</Text>
              <View style={styles.pottedBallsRow}>
                  {player1Potted.map(b => (
                      <View key={`player-potted-${b.id}`} style={[styles.smallBall, { backgroundColor: b.color }]}>
                        {b.number >= 9 && b.number <= 15 && <View style={styles.smallStripe} />}
                      </View>
                  ))}
              </View>
          </View>
          <View style={styles.cpuScoreboard}>
              <Text style={styles.scoreboardLabel}>{player2Name} ({player2BallType === 'solid' ? 'Lisas' : player2BallType === 'stripe' ? 'Rayadas' : 'N/A'}): {player2Score}/7</Text>
              <View style={styles.pottedBallsRow}>
                  {player2Potted.map(b => (
                      <View key={`cpu-potted-${b.id}`} style={[styles.smallBall, { backgroundColor: b.color }]}>
                        {b.number >= 9 && b.number <= 15 && <View style={styles.smallStripe} />}
                      </View>
                  ))}
              </View>
          </View>
      </View>
      {/* Contenedor de la mesa */}
      <View style={styles.tableOuter}>
        <ImageBackground source={TABLE_IMAGE} style={[styles.tableInner, { height: actualTableHeight }]} imageStyle={{ resizeMode: 'stretch' }} {...pan.panHandlers}>
          {/* Línea de apuntado */}
          <Animated.View style={{
            position: 'absolute',
            left: aimLinePos.x,
            top: aimLinePos.y,
            width: 200, // Longitud fija
            opacity: aimLineOpacity,
            transform: [{ 
              rotate: aimLineRotation.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] }) 
            }],
              transformOrigin: 'left center',
              overflow: 'hidden',
              height: 10, // Altura suficiente para el texto
          }}>
            <Text style={styles.aimLineText}>{'• '.repeat(50)}</Text>
          </Animated.View>
          {/* Taco del jugador */}
          {(currentPlayer === 'player1' || currentPlayer === 'player2') && !ballsAreMoving && <Animated.Image 
            source={require('./assets/spr_stick.png')} 
            style={[
              styles.cue,
              { 
                left: stickPos.x, 
                top: stickPos.y, 
                transform: [
                  { rotate: stickRotation.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] }) },
                  { translateX: stickPullback.interpolate({ inputRange: [-200, 0], outputRange: [-120, 0], extrapolate: 'clamp' }) }
                ]
              }]} />}
          {/* Bolas en la mesa */}
          {ballRef.current.map((b) => {
            const ballStyle = {
              left: b.x - BALL_RADIUS,
              top: b.y - BALL_RADIUS,
              width: BALL_RADIUS * 2,
              height: BALL_RADIUS * 2,
              borderRadius: BALL_RADIUS,
              backgroundColor: b.color,
              opacity: opacityMap.current.get(b.id) || 0,
            };
            return (<Animated.View key={b.id} style={[styles.ball, ballStyle]}>
              {b.number >= 9 && b.number <= 15 && <View style={styles.stripe} />}
              {b.number !== 0 && <Text style={styles.ballNum}>{b.number}</Text>}
            </Animated.View>);
          })}
        </ImageBackground>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Text style={styles.backBtnText}>← Menú</Text>
        </TouchableOpacity>
        {/* Botón de silencio */}
        <TouchableOpacity style={styles.muteBtn} onPress={onToggleMute}>
          <Text style={styles.muteBtnText}>{isMuted ? '🔇' : '🔊'}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

/** Pantalla del menú principal. */
function MenuScreen({ onSelectMode }: { onSelectMode: (mode: GameMode) => void }): React.ReactElement {
  const [modalVisible, setModalVisible] = useState(false);
  const [instructionsModalVisible, setInstructionsModalVisible] = useState(false);

  return (
    <ImageBackground
      source={{ uri: 'https://bookgame.io/_next/image?url=https%3A%2F%2Fstrapi.bookgame.io%2Fuploads%2FOkladki_Blog_4ff0015f22.png&w=828&q=75' }}
      style={styles.backgroundImage}
    >
      <View style={styles.overlay}>
        <Text style={styles.title}>8-Ball Fury</Text>
        <TouchableOpacity style={styles.startButton} onPress={() => setModalVisible(true)}>
          <Text style={styles.buttonText}>Iniciar Juego</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.instructionsButton} onPress={() => setInstructionsModalVisible(true)}>
          <Text style={styles.buttonText}>Instrucciones</Text>
        </TouchableOpacity>
      </View>

      {/* Modal: Seleccionar modo de juego */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Seleccionar Modo</Text>
            <TouchableOpacity 
              style={styles.modalButton} 
              onPress={() => {
                setModalVisible(false);
                onSelectMode('vs-cpu');
              }}
            >
              <Text style={styles.buttonText}>Jugar contra CPU</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.modalButton}
              onPress={() => {
                setModalVisible(false);
                onSelectMode('2-player');
              }}
            >
              <Text style={styles.buttonText}>Jugador 1 vs Jugador 2</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.closeButton} 
              onPress={() => setModalVisible(false)}
            >
              <Text style={styles.closeButtonText}>Cerrar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal: Instrucciones y créditos */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={instructionsModalVisible}
        onRequestClose={() => setInstructionsModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Cómo Jugar</Text>
            <ScrollView style={styles.scrollContainer}>
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Reglas Básicas</Text>
                <View style={styles.instructionsContainer}>
                  <Text style={styles.instructionsText}><Text style={styles.boldText}>Objetivo:</Text> Ser el primer jugador en meter todas las bolas de su grupo (lisas o rayadas) y luego meter legalmente la bola 8.</Text>
                  <Text style={styles.instructionsText}><Text style={styles.boldText}>Asignación:</Text> La mesa está 'abierta' hasta que un jugador mete una bola. El grupo de esa bola (lisas 1-7 o rayadas 9-15) se le asigna.</Text>
                  <Text style={styles.instructionsText}><Text style={styles.boldText}>Faltas:</Text> Meter la bola blanca o no golpear primero una bola de tu grupo resulta en un cambio de turno.</Text>
                  <Text style={styles.instructionsText}><Text style={styles.boldText}>Ganar/Perder:</Text> Ganas metiendo la bola 8 después de todas las de tu grupo. Pierdes si metes la bola 8 antes de tiempo.</Text>
                </View>
              </View>
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Créditos</Text>
                <Text style={styles.developerName}>Kelvin Ortega</Text>
                <Text style={styles.developerName}>Jimena Macias</Text>
                <Text style={styles.developerName}>Edgar Cervantes</Text>
              </View>
            </ScrollView>
            <TouchableOpacity
              style={[styles.modalButton, styles.exitButton]}
              onPress={() => setInstructionsModalVisible(false)}
            >
              <Text style={styles.buttonText}>Salir</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ImageBackground>
  );
}

const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

/** Componente raíz: gestiona pantallas y música. */
export default function App(): React.ReactElement {
  const [screen, setScreen] = useState<'menu' | 'game'>('menu'); // Pantalla actual.
  const [gameMode, setGameMode] = useState<GameMode>('vs-cpu'); // Modo de juego.
  const menuMusicRef = useRef<Sound | null>(null); // Música del menú.
  const gameMusicRef = useRef<Sound | null>(null); // Música del juego.
  const [isMuted, setIsMuted] = useState(false); // Estado de silencio.

  // Bloquea la orientación a horizontal.
  useEffect(() => {
    Orientation.lockToLandscape();

    return () => {
      Orientation.unlockAllOrientations();
    };
  }, []);

  // Carga la música.
  useEffect(() => {
    Sound.setCategory('Playback'); // Necesario para iOS

    // Cargar música del menú
    const menuMusic = new Sound('background_music.mp3', Sound.MAIN_BUNDLE, (error) => {
      if (error) {
        console.log('Error al cargar la música del menú', error);
        return;
      }
      menuMusic.setNumberOfLoops(-1);
      menuMusicRef.current = menuMusic;
      if (screen === 'menu') menuMusic.play();
    });

    // Cargar música del juego
    const gameMusic = new Sound('background2_music.mp3', Sound.MAIN_BUNDLE, (error) => {
      if (error) {
        console.log('Error al cargar la música del juego', error);
        return;
      }
      gameMusic.setNumberOfLoops(-1);
      gameMusicRef.current = gameMusic;
      if (screen === 'game') gameMusic.play();
    });

    return () => {
      menuMusicRef.current?.stop().release();
      gameMusicRef.current?.stop().release();
    };
  }, []);

  // Controla la música según la pantalla.
  useEffect(() => {
    if (screen === 'menu') {
      gameMusicRef.current?.stop();
      menuMusicRef.current?.play();
    } else {
      menuMusicRef.current?.stop();
      gameMusicRef.current?.play();
    }
  }, [screen]);

  // Alterna el silencio.
  const toggleMute = () => setIsMuted(prev => !prev);

  // Aplica el volumen (0 o 1) según `isMuted`.
  useEffect(() => {
    const volume = isMuted ? 0 : 1;
    menuMusicRef.current?.setVolume(volume);
    gameMusicRef.current?.setVolume(volume);
  }, [isMuted]);

  // Renderiza la pantalla actual.
  return screen === 'menu' ? (
    <MenuScreen 
      onSelectMode={(mode) => {
        setGameMode(mode);
        setScreen('game');
      }} 
    />
  ) : (
    <GameScreen 
      onBack={() => setScreen('menu')} 
      gameMode={gameMode}
      isMuted={isMuted}
      onToggleMute={toggleMute}
    />
  );
}

// Estilos
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  backgroundImage: {
    flex: 1,
    resizeMode: 'cover',
  },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  title: {
    fontSize: 48,
    fontFamily: 'Algerian',
    color: 'white',
    marginBottom: 50,
  },
  startButton: {
    backgroundColor: '#4CAF50',
    padding: 15,
    borderRadius: 10,
  },
  instructionsButton: {
    backgroundColor: '#2196F3', // Un color diferente para distinguirlo
    padding: 15,
    borderRadius: 10,
    marginTop: 20, // Espacio entre los botones
  },
  buttonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  modalContent: {
    backgroundColor: 'white',
    padding: 20,
    borderRadius: 10,
    width: '80%',
    alignItems: 'center',
    maxHeight: '85%', // Limita la altura máxima del modal para que no se salga de la pantalla
  },
  scrollContainer: {
    width: '100%',
    marginBottom: 15, // Espacio entre el scroll y el botón de salir
  },
  modalTitle: {
    fontSize: screenWidth * 0.05, // Tamaño de fuente responsivo
    fontWeight: 'bold',
    marginBottom: 20,
  },
  modalButton: {
    backgroundColor: '#2196F3',
    padding: 15,
    borderRadius: 10,
    marginVertical: 10,
    width: '100%',
    alignItems: 'center',
  },
  exitButton: {
    backgroundColor: '#6c757d', // Un color gris para el botón de salir
    marginTop: 10,
  },
  closeButton: {
    marginTop: 20,
  },
  closeButtonText: {
    color: '#2196F3',
    fontSize: 16,
  },
  instructionsContainer: {
    alignSelf: 'stretch',
  },
  instructionsText: {
    fontSize: screenWidth * 0.025, // Tamaño de fuente responsivo
    marginBottom: 8,
    textAlign: 'left',
    color: '#444',
  },
  boldText: {
    fontWeight: 'bold',
    color: '#000',
  },
  section: {
    width: '100%',
    padding: 15,
    backgroundColor: '#f0f0f0',
    borderRadius: 8,
    marginBottom: 15,
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: screenWidth * 0.035, // Tamaño de fuente responsivo
    fontWeight: 'bold',
    marginBottom: 10,
  },
  developerName: {
    fontSize: screenWidth * 0.03, // Tamaño de fuente responsivo
  },
  winnerText: {
    fontSize: 18,
    textAlign: 'center',
    marginVertical: 20,
  },
  tableOuter: { flex: 1, position: 'relative', justifyContent: 'center' },
  tableInner: { width: '100%', position: 'relative', overflow: 'hidden' },
  ball: { position: 'absolute', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(0,0,0,0.25)' },
  ballNum: { fontWeight: '700', color: '#000', fontSize: 8, zIndex: 1 },
  stripe: {
    position: 'absolute',
    height: '40%',
    width: '100%',
    backgroundColor: 'white',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(0,0,0,0.25)',
  },
  cue: { position: 'absolute', width: 200, height: 32, resizeMode: 'contain', marginLeft: -100, marginTop: -16 },
  backBtn: { position: 'absolute', bottom: 20, right: 10, backgroundColor: 'rgba(0,0,0,0.7)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6, zIndex: 100, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
  backBtnText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  muteBtn: { position: 'absolute', top: '50%', left: 10, transform: [{ translateY: -14 }], backgroundColor: 'rgba(0,0,0,0.7)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, zIndex: 100, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
  muteBtnText: { color: '#fff', fontSize: 16 },
  turnIndicator: {
    position: 'absolute',
    top: '50%', // Centrado verticalmente en la pantalla
    right: -25, // Posicionado en el borde derecho
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: 5,
    borderRadius: 5,
    zIndex: 100,
    transform: [{ rotate: '-90deg' }], // Rotado para que sea vertical
  },
  cpuIndicator: {
    position: 'absolute',
    top: 10,
    right: 10,
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: 5,
    borderRadius: 5,
    zIndex: 100,
    width: 'auto', 
  },
  scoreboardContainer: {
    position: 'absolute',
    top: 2, // Aún más pegado al borde superior
    alignSelf: 'center', // 
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(0,0,0,0.25)', // Mucho más transparente
    paddingVertical: 2, // Padding mínimo
    paddingHorizontal: 5,
    borderRadius: 5,
    zIndex: 100,
  },
  playerScoreboard: {
    alignItems: 'center',
    flex: 1,
    marginRight: 5,
  },
  cpuScoreboard: {
    alignItems: 'center',
    flex: 1,
    marginLeft: 5,
  },
  scoreboardLabel: {
    color: 'white',
    fontSize: 10, // Texto más pequeño
    fontWeight: 'bold',
    marginBottom: 2,
  },
  pottedBallsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  aimLineText: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: 12,
    lineHeight: 12,
    letterSpacing: 4, // Espacio entre los puntos
    position: 'absolute',
    top: -5, // Centra los puntos verticalmente
  },
  smallBall: {
    width: 10, // Bolas aún más pequeñas
    height: 10,
    borderRadius: 5,
    margin: 0.5, // Menos margen entre bolas
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  smallStripe: {
    height: '40%',
    width: '100%',
    backgroundColor: 'white',
  },
});
