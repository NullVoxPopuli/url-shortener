#!/bin/bash
#
# NOTE:
#  using pg_dump to create a backup
#
#    pg_dump -d "postgresql://username:password@hostname:5432/database_name" -f backup.sql
#
#  to see existing schemas
#
#    psql postgres://postgres:password@localhost:5432 -c '\dn'
set -e

backup_file=$1

echo "Deleting local DB (public, _heroku) @ localhost:5432"

psql postgres://postgres:password@localhost:5432 \
  -c 'DROP SCHEMA IF EXISTS _heroku CASCADE;
      DROP SCHEMA IF EXISTS public CASCADE;
      CREATE SCHEMA public;'

echo "Restoring from backup, $backup_file"

psql postgres://postgres:password@localhost:5432 -f $backup_file

echo "Running migrations..."

node ace migration:run

echo "Done!"


