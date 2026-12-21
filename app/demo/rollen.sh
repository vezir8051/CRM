#!/bin/sh
# Läuft einmal beim ersten Start der Datenbank: Rollen wie in der Produktion (App-Rolle ohne BYPASSRLS)
set -e
. /s/demo.env
psql -v ON_ERROR_STOP=1 --username postgres <<SQL
CREATE ROLE crm_owner LOGIN PASSWORD '$PG_OWNER_PW';
CREATE ROLE crm_app LOGIN PASSWORD '$PG_APP_PW' NOBYPASSRLS;
CREATE DATABASE crm OWNER crm_owner;
SQL
