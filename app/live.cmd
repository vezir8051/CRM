@echo off
rem Rapport CRM Live-Demo: Doppelklick startet alles. Fenster offen lassen.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0live.ps1" & pause & exit /b
