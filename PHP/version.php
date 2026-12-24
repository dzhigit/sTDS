<?php
$build = file_get_contents("build.txt");
$ctx = stream_context_create(array(
    'http' => array(
        'timeout' => 2
        )
    )
);

$server_version = @file_get_contents("http://jacksoft.biz/tdsversion.txt", 0, $ctx);

if(strlen($server_version) != 6) $server_version = "000000";

$server_version = "<u><font size=3><a href='#' onClick=\"window.open('{$scripturl}whatsnew.php','WhatsNew','width=800,height=600,toolbar=no,menubar=no,status=no,resizable=yes')\" alt='Whats New?'>$server_version</a></font></u>";

$version="Build {$build} (Last on <a href='http://jacksoft.biz'>jacksoft.biz</a>: Build <font color=red><strong>{$server_version}</strong></font>)";

?>