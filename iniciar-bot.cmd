@echo off
chcp 65001 >nul
title Bot de ofertas - deixe esta janela aberta
cd /d "%~dp0"
:loop
call npm run bot
echo.
echo O bot parou. Religando em 30 segundos (feche esta janela para desligar de vez)...
timeout /t 30 >nul
goto loop
