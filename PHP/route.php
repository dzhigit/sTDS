<?php
include_once (dirname(__FILE__)."/config.php");
include_once (dirname(__FILE__)."/functions.php");

$redic_script_name_target = "got.php";

if(isset($_GET['ppp'])){
  if(FormSecure($_GET['ppp'])=="out"){
    $loginok=false;
    setcookie('pwd', "", time()-3600);
    session_destroy();
    header("Location: enter.php");
    exit;
  }
}

$split=explode('to/', $_SERVER['REQUEST_URI']);

$url='/'.$redic_script_name_target.'?sid=';
if(!isset($split[1])){
  $id=0;
}else{  
  $splitHash=explode('/', $split[1]);
  
  $id=preg_replace('/[^\d]+/sim', '', $splitHash[0]);
  $url.=$id;
  $_GET['sid']=$id;
  
}

$url.='&'.$_SERVER['QUERY_STRING'];
$_SERVER['REQUEST_URI']=$url;

require_once dirname(__FILE__).'/'.$redic_script_name_target;

?>