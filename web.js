/* 웹 판 표시. 이 값이 있으면 app.js 가 휴대폰에만 있는 기능(캡처 읽기, 알림)을 감춘다. */
window.SURVIVAL_WEB = '0.1.33';
if ('serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
