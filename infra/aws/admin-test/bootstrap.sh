#!/bin/bash
set -Eeuo pipefail
umask 077
exec >> /var/log/commonwealth-bootstrap.log 2>&1
trap 'echo "Bootstrap failed at line $LINENO" >&2' ERR
# All package downloads use the isolated subnet's restricted S3 endpoint.
dnf -y --releasever=latest install nginx nodejs24 openssl policycoreutils-python-utils amazon-cloudwatch-agent
systemctl disable --now sshd || true
test "$(getenforce)" != Disabled
setenforce 1
sed -i -E 's/^SELINUX=.*/SELINUX=enforcing/' /etc/selinux/config
id commonwealth >/dev/null 2>&1 || useradd --system --home-dir /opt/commonwealth --shell /sbin/nologin commonwealth
install -d -m 0755 /srv/commonwealth /srv/commonwealth/admin
install -d -m 0750 -o root -g commonwealth /opt/commonwealth /etc/commonwealth
install -d -m 0700 /etc/nginx/tls /var/log/commonwealth
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
# Object versions and independent SHA-256 checks are pinned, not mutable latest keys.
aws s3api get-object --region '${AWS::Region}' --bucket '${SourceBucket}' --key '${BundleKey}' --version-id '${BundleVersion}' "$work/admin.tar.gz" >/dev/null
printf '%s  %s\n' '${BundleSha256}' "$work/admin.tar.gz" | sha256sum --check --strict -
aws s3api get-object --region '${AWS::Region}' --bucket '${SourceBucket}' --key '${CaKey}' --version-id '${CaVersion}' "$work/rds.pem" >/dev/null
printf '%s  %s\n' '${CaSha256}' "$work/rds.pem" | sha256sum --check --strict -
install -m 0644 "$work/rds.pem" /etc/commonwealth/rds-global-bundle.pem
tar --no-same-owner --no-same-permissions -xzf "$work/admin.tar.gz" -C /opt/commonwealth
test -f /opt/commonwealth/admin/index.html
test -f /opt/commonwealth/api/dist/server.js
cp -a /opt/commonwealth/admin/. /srv/commonwealth/admin/
chown -R root:root /srv/commonwealth/admin
find /srv/commonwealth/admin -type d -exec chmod 0755 {} +
find /srv/commonwealth/admin -type f -exec chmod 0644 {} +
chown -R root:commonwealth /opt/commonwealth/api
chmod -R g+rX,o-rwx /opt/commonwealth/api
# Local-only test TLS: private key generated on the host and never exported.
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:secp384r1 -nodes -days 90 \
  -subj /CN=localhost -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
  -addext 'basicConstraints=critical,CA:FALSE' \
  -keyout /etc/nginx/tls/admin-private.key -out /etc/nginx/tls/admin-fullchain.pem
chmod 0600 /etc/nginx/tls/admin-private.key
chmod 0644 /etc/nginx/tls/admin-fullchain.pem
# The hardened configs are embedded here at packaging time.
printf '%s' '__MAIN_CONFIG__' | base64 -d > /etc/nginx/nginx.conf
printf '%s' '__ADMIN_CONFIG__' | base64 -d > /etc/nginx/conf.d/admin.conf
rm -f /etc/nginx/conf.d/default.conf
semanage fcontext -a -t httpd_sys_content_t '/srv/commonwealth/admin(/.*)?'
restorecon -RF /srv/commonwealth/admin /etc/nginx
setsebool -P httpd_can_network_connect on
cat > /etc/commonwealth/api.env <<'ENV'
NODE_ENV=production
PORT=8080
HOST=127.0.0.1
API_SURFACE=private
APP_ORIGINS=https://localhost:8443
COGNITO_USER_POOL_ID=${CognitoPool}
COGNITO_APP_CLIENT_ID=${CognitoClient}
DATABASE_HOST=${DatabaseHost}
DATABASE_NAME=commonwealth
DATABASE_USER=cw_api
DATABASE_PORT=5432
DATABASE_AUTH_MODE=iam
DATABASE_TOPOLOGY=regional-test
DEPLOYMENT_ENVIRONMENT=test
DATABASE_REGION=${AWS::Region}
DATABASE_SSL_CA=/etc/commonwealth/rds-global-bundle.pem
CERTIFICATION_ISSUANCE_ENABLED=false
CONTACT_KEY_ARN=${ContactKeyArn}
AWS_ENDPOINT_URL_KMS=https://${KmsDns}
SITE_ADMIN_EMAIL=admin@commonwealthcollective.website
ENV
chown root:commonwealth /etc/commonwealth/api.env
chmod 0640 /etc/commonwealth/api.env
touch /var/log/commonwealth/api.log
chmod 0600 /var/log/commonwealth/api.log
cat > /etc/systemd/system/commonwealth-api.service <<'UNIT'
[Unit]
Description=CommonWealth private admin test API
After=network-online.target
Wants=network-online.target
[Service]
Type=simple
User=commonwealth
Group=commonwealth
WorkingDirectory=/opt/commonwealth/api
EnvironmentFile=/etc/commonwealth/api.env
ExecStart=/usr/bin/node-24 /opt/commonwealth/api/dist/server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
PrivateDevices=true
ProtectClock=true
ProtectHostname=true
ProtectKernelLogs=true
RestrictRealtime=true
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
CapabilityBoundingSet=
AmbientCapabilities=
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
LockPersonality=true
UMask=0077
StandardOutput=append:/var/log/commonwealth/api.log
StandardError=inherit
[Install]
WantedBy=multi-user.target
UNIT
cat > /etc/logrotate.d/commonwealth-api <<'ROTATE'
/var/log/commonwealth/api.log {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
    create 0600 root root
}
ROTATE
cat > /opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json <<'CW'
{"logs":{"logs_collected":{"files":{"collect_list":[
{"file_path":"/var/log/nginx/access.log","log_group_name":"/commonwealth/${AWS::StackName}/nginx-access","log_stream_name":"{instance_id}"},
{"file_path":"/var/log/nginx/error.log","log_group_name":"/commonwealth/${AWS::StackName}/nginx-error","log_stream_name":"{instance_id}"},
{"file_path":"/var/log/commonwealth/api.log","log_group_name":"/commonwealth/${AWS::StackName}/api","log_stream_name":"{instance_id}"},
{"file_path":"/var/log/commonwealth-bootstrap.log","log_group_name":"/commonwealth/${AWS::StackName}/bootstrap","log_stream_name":"{instance_id}"}
]}}}}
CW
# cloud-init creates files with cloud_log_t; standard policy labels are
# required before the unprivileged service starts. Never disable enforcement.
restorecon -RF /var/log/commonwealth /opt/commonwealth /etc/commonwealth /etc/systemd/system/commonwealth-api.service
systemctl daemon-reload
nginx -t
systemctl enable --now commonwealth-api nginx
/opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -c file:/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json -s
curl --fail --silent --show-error --retry 12 --retry-delay 5 --retry-connrefused --max-time 15 --cacert /etc/nginx/tls/admin-fullchain.pem https://localhost/ >/dev/null
curl --fail --silent --show-error --retry 12 --retry-delay 5 --retry-connrefused --max-time 15 http://127.0.0.1:8080/health/ready
echo 'Admin bootstrap completed'
