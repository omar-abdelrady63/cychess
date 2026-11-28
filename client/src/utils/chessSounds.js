const playAudio = (src) => {
    if (typeof Audio === 'undefined') return;
    const audio = new Audio(src);
    audio.play().catch(() => {});
};

export const playFinishSound = () => playAudio('/assets/sounds/finish.mp3');
export const playNotifySound = () => playAudio('/assets/sounds/notify.mp3');

export function playMoveSound(move, isCheck = false) {
    if (isCheck) {
        playAudio('/assets/sounds/check.mp3');
    } else if (move?.san?.includes('O-O')) {
        playAudio('/assets/sounds/castle.mp3');
    } else if (move?.captured) {
        playAudio('/assets/sounds/capture.mp3');
    } else {
        playAudio('/assets/sounds/move.mp3');
    }
}
