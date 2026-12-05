<?php
$this->WFdbhost = getenv('DB_HOST') ?: 'db';
$this->WFdbport = (int)(getenv('DB_PORT') ?: 3306);
$this->WFdbname = getenv('DB_NAME') ?: 'openxe';
$this->WFdbuser = getenv('DB_USER') ?: 'openxe';
$this->WFdbpass = getenv('DB_PASSWORD') ?: 'openxe';
$this->WFuserdata = getenv('USERDATA_PATH') ?: '/var/www/html/userdata';
