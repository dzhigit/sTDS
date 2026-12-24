<?php
include_once (dirname(__FILE__)."/config.php");

error_reporting(0);
$redic_script_name_target = "got.php";

$url = getenv('REQUEST_URI');
$url = str_replace($redic_script, $redic_script_name_target, $url);
setcookie("goggle", "goggle", time()+100);
header("Location: $url");

?>