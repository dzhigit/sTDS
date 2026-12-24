<?php
require_once('simple_tds_route_crypt.php');

$DestURL = "http://domain.com/go.php?sid=41";
$count = 10;
$tds = new SimpleTdsRouteCryptor(10,32);

for($i=0; $i<$count; $i++)
{
echo $tds->cryptTdsRoute($DestURL)."\n";
}

?>