import { useState, useEffect, useCallback } from 'react';
import stockfishService from '../services/stockfish-service';
import BotSelectScreen from '../components/playai/BotSelectScreen';
import PlayAIBoard from '../components/playai/PlayAIBoard';
import '../styles/PlayAI.css';

const PlayAI = () => {
    const [screen, setScreen] = useState('select');
    const [selectedLevel, setSelectedLevel] = useState(null);
    const [playerColor, setPlayerColor] = useState('white');
    const [engineReady, setEngineReady] = useState(false);
    const [engineError, setEngineError] = useState(null);

    useEffect(() => {
        stockfishService
            .init()
            .then(() => setEngineReady(true))
            .catch((err) => setEngineError(err.message));
        return () => stockfishService.stop();
    }, []);

    const handleStartGame = useCallback(
        (overrideLevel = null) => {
            const activeLevel = overrideLevel && overrideLevel.id ? overrideLevel : selectedLevel;
            if (!activeLevel) return;
            if (overrideLevel && overrideLevel.id) {
                setSelectedLevel(activeLevel);
            }
            setScreen('playing');
        },
        [selectedLevel]
    );

    const handleChooseOpponent = useCallback(() => {
        setScreen('select');
        setSelectedLevel(null);
    }, []);

    if (screen === 'playing' && selectedLevel) {
        return (
            <PlayAIBoard
                key={selectedLevel.id}
                level={selectedLevel}
                playerColor={playerColor}
                onChooseOpponent={handleChooseOpponent}
            />
        );
    }

    return (
        <BotSelectScreen
            selectedLevel={selectedLevel}
            onSelectLevel={setSelectedLevel}
            playerColor={playerColor}
            onSelectColor={setPlayerColor}
            engineReady={engineReady}
            engineError={engineError}
            onStartGame={handleStartGame}
        />
    );
};

export default PlayAI;
