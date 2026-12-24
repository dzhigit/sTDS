<?php
include_once (dirname(__FILE__)."/config.php");
include_once (dirname(__FILE__)."/functions.php");

if($is_ip_access == '1')
{
  $is_denied = true;
  $ip=getip(); //IP-адрес серфера
  $ccc = sizeof($ip_access);
  for($i=0; $i<$ccc; $i++)
  {
   if(eregi("^{$ip_access[$i]}", $ip))
   {
    $is_denied = false;
    break;
   }
  }
 if($is_denied == true)
 {
    header('HTTP/1.1 403 Forbidden');
    die("<h1>403 Forbidden</h1>");
 }
}

include_once (dirname(__FILE__)."/login.php");

$w=600; // Ширина графика
$h=240; // Высота графика
$l=0; // Цена горизонтального деления
$n=20; //кол-во горизонт линий


if($_GET['t24']>$_GET['tl24']){
  $max=gg('t24');
}else{
  $max=gg('tl24');
}

for($i=1;$i<25;$i++){
  //график сегодня
  if(gg('t'.($i-1))>$l)
    $l=gg('t'.($i-1));
  if(gg('t'.($i))>$l)
    $l=gg('t'.($i));
  if(gg('tl'.($i-1))>$l)
    $l=gg('tl'.($i-1));
  if(gg('tl'.($i))>$l)
    $l=gg('tl'.($i));
}

if($max==0){
  $max=1;
}
$max=ceil($max/$l)*$l;

$kx=round(($w-50)/24);
$ky=$h/$max;
$ky2=$max/$n;

$im=imagecreate($w, $h+30);
$background_color=imagecolorallocate($im, 255, 255, 255); //цвет фона
$color=imagecolorallocate($im, 0, 0, 255); //цвет графика за сегодня
$color2=imagecolorallocate($im, 204, 102, 0); //цвет графика за предыдущий день
$color3=imagecolorallocate($im, 200, 200, 200); //цвет линий разметки


//Вертикальные линии и надписи
for($i=1;$i<25;$i++){
  $x1=$i*$kx;
  $y1=$h-$ky*$max;
  $x2=$i*$kx;
  $y2=$h;
  imageline($im, $x1, $y1, $x2, $y2, $color3);
  imagestring($im, 2, $x1, $y2, ($i-1), $color);
}

//Горизонтальные линии и надписи
for($i=0;$i<$n+1;$i++){
  $x1=$kx;
  $y1=$h-round($i*$ky2*$ky);
  ;
  $x2=$kx*24;
  $y2=$h-round($i*$ky2*$ky);
  imageline($im, $x1, $y1, $x2, $y2, $color3);
  
  $x1=0;
  $y1=$h-round($i*$ky2*$ky);
  imagestring($im, 2, $x1, $y1, round($ky2*$i), $color);
}

for($i=2;$i<25;$i++){
  //график сегодня
  $x1=($i-1)*$kx;
  $y1=$h-round(gg('t'.($i-1))*$ky);
  $x2=($i-1)*$kx+$kx;
  $y2=$h-round(gg('t'.$i)*$ky);
  imageline($im, $x1, $y1, $x2, $y2, $color);
  imageline($im, $x1, $y1+1, $x2, $y2+1, $color);
  
  //график вчера
  $x1=($i-1)*$kx;
  $y1=$h-round(gg('tl'.($i-1))*$ky);
  $x2=($i-1)*$kx+$kx;
  $y2=$h-round(gg('tl'.$i)*$ky);
  imageline($im, $x1, $y1, $x2, $y2, $color2);
  imageline($im, $x1, $y1+1, $x2, $y2+1, $color2);
}

imagepng($im);
imagedestroy($im);
?>