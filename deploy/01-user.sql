\set ON_ERROR_STOP on
\getenv app_password APP_DB_PASSWORD
CREATE ROLE almaestate LOGIN PASSWORD :'app_password';
CREATE DATABASE almaestate OWNER almaestate;
