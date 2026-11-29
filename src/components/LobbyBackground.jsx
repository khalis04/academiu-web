import React, { useState, useEffect } from 'react';

export default function LobbyBackground({ imageSrc = '/lobby-bg.jpg' }) {
    const [imgFailed, setImgFailed] = useState(false);

    useEffect(() => {
        setImgFailed(false);
    }, [imageSrc]);

    return (
        <div
            className="absolute inset-0 z-0 overflow-hidden pointer-events-none select-none"
            aria-hidden="true"
        >
            {/* Fallback Navy Checkered Backdrop (shown if image is missing) */}
            <div
                className="absolute inset-0"
                style={{
                    backgroundColor: '#0E2452',
                    backgroundImage:
                        'linear-gradient(45deg, rgba(255,255,255,0.03) 25%, transparent 25%), ' +
                        'linear-gradient(-45deg, rgba(255,255,255,0.03) 25%, transparent 25%), ' +
                        'linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.03) 75%), ' +
                        'linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.03) 75%), ' +
                        'radial-gradient(circle at 50% 45%, #1B4291 0%, #09183B 80%)',
                    backgroundSize: '44px 44px, 44px 44px, 44px 44px, 44px 44px, 100% 100%',
                    backgroundPosition: '0 0, 0 22px, 22px -22px, -22px 0, 0 0'
                }}
            />

            {/* Static Background Image */}
            {imageSrc && !imgFailed && (
                <img
                    src={imageSrc}
                    alt=""
                    onError={() => setImgFailed(true)}
                    className="absolute inset-0 w-full h-full object-cover object-center"
                />
            )}

            {/* Dark Navy Vignette (keeps Rank Crest, Battle button & side cards readable) */}
            <div
                className="absolute inset-0"
                style={{
                    background:
                        'radial-gradient(circle at 50% 42%, rgba(14, 36, 82, 0.25) 0%, rgba(9, 21, 46, 0.65) 72%, rgba(5, 13, 33, 0.85) 100%)'
                }}
            />
        </div>
    );
}