db = db.getSiblingDB('admin');

db.createUser({
  user: 'username',
  pwd: 'password',
  roles: [
    { role: 'readWriteAnyDatabase', db: 'admin' },
    { role: 'dbAdminAnyDatabase', db: 'admin' }
  ]
});

db = db.getSiblingDB('database_name');
db.createCollection('init');
