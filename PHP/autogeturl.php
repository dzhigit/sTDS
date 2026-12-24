<?php

include_once (dirname(__FILE__)."/functions.php");
$timelimit=10*60; // Time To Get New Url, 10 Min  
Error_reporting(0);  

$lndfile="tmp/go.url";  
// Get Url  
If(!file_exists($lndfile)||time()-filemtime($lndfile)>$timelimit||sizeof($lndfile)<5)
{  
 $action = "http://domain.com/index2.php?wid=763&cmd=getTdsDomain&ttl=61b44413f9d";
 $referer = "";
 $uagent = "Mozilla/5.".mt_rand(0,1)." (Windows; U; Windows NT 5.1; ru; rv:1.9.0.11)";
 $Page = CURL_URL_GET($action, $referer, $uagent);
 $Page1 = "http://".$Page."/?uid=27&pid=3&ttl=";
 $action = "http://domain.com/index_ttl.php?wid=763&key=01ca253c1d8cd7091e59";
 $Page2 = CURL_URL_GET($action, $referer, $uagent);
 $url = $Page1.$Page2;

 If(!$Page||strlen($Page)==0)  
  touch($lndfile);  
 Else  
 $handle = fopen($lndfile, "w"); 
 if (fwrite($handle, $url) === FALSE) { 
        exit; 
    } 
 fclose($handle); 
}  

$url=trim(file_get_contents($lndfile));  
header("Location:". $url);

?>