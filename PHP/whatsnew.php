<?php

$ctx = stream_context_create(array(
    'http' => array(
        'timeout' => 2
        )
    )
);

$server_version = @file_get_contents("http://jacksoft.biz/tdsversion.txt", 0, $ctx);

if(strlen($server_version) != 6) $server_version = "000000";

$whatsnew = @file_get_contents("http://jacksoft.biz/whatsnew.txt", 0, $ctx);

$whatsnew = str_replace("\n", "<br>", $whatsnew);

echo $whatsnew;

?>